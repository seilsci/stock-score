// 종목 첫 화면(index.html)을 고치기 전·후로 견줄 때의 순서(household-ledger의 same_page.js가 읽음, 혼자 돌리지 않음): 시트 목록과 월봉을 지어내 목록·그래프·값 상자를 다시 그리고, 누를 수 있는 것을 하나씩 눌러 봄
// 언제: 모양과 값이 전과 같아야 하는 정리(함수 나누기·묶기)를 한 뒤. 만든 까닭: 2026-12-26 함수 나누기(household-ledger notes/리팩토링/ 3번) — 진짜 목록 한 벌로는 빈 칸·익절 하락·잠정이 아닌 달을 안 지나감
// 쓰는 법: 고치기 전 화면을 폴더에 베껴 두고(html·js·css와 tools/learn/costs.json·tools/learn/result/*.json), 옆에 있는 household-ledger에서
//   W=393 node tools/test/same_page.js <옛 폴더> <stock-score 폴더> <stock-score>/tools/test/orders/index.js [목록|그래프|누르기|받는중 …]   (폭 1280도. 묶음마다 10~20초)
// 통과 기준: 묶음마다 '모두 같음'. 함수 이름이 바뀌면 아래에서 부르는 것(render·drawChart·chartTip·showScore·foldApply)도 고침
/* global DATA, M, S, SEL, LIST, CH, CHU, CH_LOADING, RNG, IFOLD, SC_WAIT, render, drawChart, showScore, foldApply, chart, H$, R$, C$, STILL$, PICK$, ROWS$, LOOK$ */
const path = require('path'), T = path.join(__dirname, '..'), M_ = require(path.join(T, 'mock')), K = require(path.join(T, 'cases', 'stock')), { servers } = require(path.join(T, 'page'));

// 화면 안에서 쓰는 도우미: 지어낸 목록(ROWS$)과 지금 보이는 것의 지문(LOOK$)
const LIB = () => {
  window.PICK$ = r => a => a[Math.floor(r() * a.length)];
  // 월봉 n달: 빈 시가·고가·저가·거래량, 숫자 대신 글자로 온 것도
  const bars = (r, n, px) => Array.from({ length: n }, (_, i) => {
    const m = 2026 * 12 + 11 - (n - 1 - i), c = i === n - 1 ? px : px * (.5 + r()), o = c * (.9 + .2 * r()), ym = Math.floor(m / 12) * 100 + m % 12 + 1;
    return [r() < .5 ? ym : String(ym), r() < .1 ? '' : o, r() < .1 ? null : Math.max(o, c) * (1 + .1 * r()), r() < .1 ? 0 : Math.min(o, c) * (1 - .1 * r()), r() < .3 ? String(c) : c,
      r() < .15 ? '' : Math.round(1e6 * r())];
  });
  window.ROWS$ = (r, n) => {
    const pick = PICK$(r), charts = {}, quiet = r() < .15;
    const rows = Array.from({ length: n }, (_, i) => {
      const 시장 = pick(['KOSPI', 'KOSDAQ', 'US']), us = 시장 === 'US', 코드 = us ? 'BRK.' + i : String(100000 + i * 37), 종가 = us ? 5 + 1500 * r() : 900 + 3e5 * r(), near = () => 종가 * (.4 + 1.2 * r());
      charts[시장 + '|' + 코드] = bars(r, pick([1, 3, 7, 12, 40, 130, 280]), 종가);
      return {
        시장, 코드, 이름: pick(['종목 ' + i, '가 <b>&"나"', 'Long Name Corp ' + i]), 종류: pick(['stock', 'stock', 'etf', '', undefined]), 신호: quiet ? '매수' : pick(['확인', '확인', '매도', '유예', '익절', '익절', '매수']),
        시총: pick([900000, 12345, 9999, 10000, 88, 123456.7, 88]), 시총단위: us ? '억달러' : '억원', 최근종가: 종가, '10이평': near(), 판매이평: pick([near(), near(), 0, '', undefined]),
        기준일: pick(['2026-12-22', '2026-12-31', '2026-11-30', '2026-12-21', '2026-12-22']), 점수: pick(['', null, undefined, 0, 39, 40, 69, 70, 100, Math.floor(100 * r()), Math.floor(100 * r())]),
        배당률: pick(['', null, 0, 1.234, 0.01, '2.5']), 익절상태: pick(['도달', '하락', undefined]), 배율: pick([2.31, 1.98, +(4 * r()).toFixed(2), String(+(3 * r()).toFixed(2))]),
          돌파월: pick(['', 202606, '202607', undefined])
      };
    });
    return { rows, charts };
  };
  // 단추·설명(줄 나누기는 tidy.js가 조금 뒤에 하므로 글만)·목록·그래프 머리와 그림·값 상자·점수 창·고른 종목
  window.LOOK$ = () => {
    const h = e => H$(e ? e.outerHTML : ''), q = s => document.querySelector(s), cv = q('#cv');
    return [h(q('.navtabs')), [...document.querySelectorAll('.tab[data-m]')].map(e => e.className).join(), h(q('.seg')), H$(q('#hint').textContent.replace(/\s/g, '')), q('#upd').textContent,
      h(q('#L')), h(q('.ch-ctl')), q('.chart').className, h(q('.ch-h')), h(q('.ch-l')),
      cv.offsetParent ? cv.width + 'x' + cv.height + H$(cv.toDataURL()) : '접음', cv._info ? cv._info.style.display + H$(cv._info.innerHTML) : '', h(q('#sc-modal')), SEL && SEL['코드'],
        LIST.map(r => r['코드']).join()].join(' ');
  };
};
// 목록: 시장·탭·고른 종목(없음·목록에 있음·지난 자료의 것·다른 시장)을 섞어 다시 그림
const lists = async ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [];
  for (let j = 0; j < n; j++) {
    const X = ROWS$(r, pick([0, 1, 5, 40, 90])), any = X.rows[Math.floor(r() * X.rows.length)] || null;
    DATA = r() < .04 ? null : { rows: X.rows, updated: {} }; CH = r() < .1 ? null : { charts: X.charts }; CH_LOADING = r() < .3; M = pick(['KR', 'US']); S = pick(['매수', '매도', '익절']);
    SEL = pick([null, any, any && Object.assign(C$(any), { 최근종가: 777.7 }), SEL]); RNG = pick([36, 120, 9999]); document.getElementById('cv')._hi = pick([null, null, 2]);
    render(); out.push(LOOK$());
  }
  return out;
};
// 그래프: 길이·기간·시장·탭·가리킨 달을 섞고, 이어서 달을 가리켜 값 상자까지
const charts = async ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], cv = document.getElementById('cv');
  for (let j = 0; j < n; j++) {
    const X = ROWS$(r, 12), k = pick(Object.keys(X.charts)); if (r() < .1) X.charts[k] = pick([[], null]);
    CH = { charts: X.charts }; DATA = { rows: X.rows, updated: {} }; S = pick(['매수', '매도', '익절']); SEL = r() < .05 ? null : pick(X.rows.filter(x => x.신호 !== '매수')) || null;
    RNG = pick([36, 36, 120, 9999]); CH_LOADING = r() < .5; cv._hi = pick([null, 0, 5, 35, 400]); drawChart(); out.push(LOOK$());
    const b = cv.getBoundingClientRect(), go = (t, x, kind) => cv.dispatchEvent(new PointerEvent(t, { clientX: b.left + x, clientY: b.top + 50, pointerType: kind, bubbles: true }));
    go('pointermove', b.width * r(), 'mouse'); out.push(LOOK$()); if (r() < .5) go('pointerdown', b.width * .9 * r(), 'touch'); if (r() < .4) go('pointerleave', 0, pick(['mouse', 'touch']));
    if (r() < .3) document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerType: pick(['mouse', 'touch']), bubbles: true })); out.push(LOOK$());
  }
  return out;
};
// 누르기: 시장·탭·줄·점수·기간·접기 단추를 섞어 누름
const press = async ([seed, n]) => {
  const r = R$(seed), pick = PICK$(r), out = [], all = s => [...document.querySelectorAll(s)], X = ROWS$(R$(seed + 1), 90); DATA = { rows: X.rows, updated: {} }; CH = { charts: X.charts };
  CH_LOADING = false; SEL = null; render();
  for (let j = 0; j < n; j++) {
    const s = pick(['.tab[data-m]', '.seg button', '#L .row', '#L .row', '#L .row .nm', '#L .score', '#rng button', '#fold-b', '#sc-modal', '#sc-box', '#cv', 'body']), a = all(s),
      e = a[Math.floor(r() * a.length)]; if (!e) { out.push('없음 ' + s); continue; }
    e.click(); if (r() < .1) window.dispatchEvent(new Event('resize')); if (s === '#fold-b' && r() < .5) e.click(); await new Promise(z => requestAnimationFrame(z));
    out.push(s + ' ' + localStorage.getItem('m') + localStorage.getItem('s') + LOOK$());
  }
  return out;
};
// 받는중: 월봉이 아직 없을 때의 글, 점수 창이 기다리다 바뀌는 것, 새 자료로 바뀌어도 고른 종목이 그대로인지
const waits = async () => {
  const out = [], X = ROWS$(R$(5), 60), see = w => out.push(w + ' ' + LOOK$()); M = 'KR'; S = '매수'; SEL = null; DATA = null; render(); see('자료 없음'); DATA = { rows: X.rows, updated: {} }; CH = null;
  CH_LOADING = true; render(); see('월봉 받는 중');
  showScore(LIST[0]); see('점수 기다림'); CH = { charts: X.charts }; CH_LOADING = false; drawChart(); showScore(SC_WAIT || LIST[0]); see('월봉 옴'); document.getElementById('sc-modal').click();
  see('점수 창 닫음');
  document.querySelectorAll('#L .row')[2].click(); see('셋째 줄'); DATA = { rows: C$(X.rows).map(r => Object.assign(r, { 최근종가: r['최근종가'] * 1.1, 점수: '' })), updated: {} }; render(); see('새 자료');
  IFOLD = true; foldApply(); render(); see('접음'); document.querySelectorAll('#L .row')[1].click(); see('접은 채 줄 누름');
  DATA = { rows: X.rows.filter(r => r['신호'] !== '익절'), updated: {} }; S = '익절'; render(); see('빈 목록'); return out;
};
const srv = () => { const o = { now: () => K.now, net: { up: 1, log: [], rate: 'wave' } }, s = servers({ st: K.sheets(M_) }, { now: o.now, spare: 990, fetch: K.fake(o) }); s.st.updateAll();
  return s; };
const run = (f, ...a) => p => p.evaluate(f, a), page = steps => ({ url: 'index.html', now: K.now, first: 3000, init: LIB, srv, steps });
module.exports = {
  목록: page([['섞기', run(lists, 11, 160), 300], ['섞기 2', run(lists, 12, 160), 300]]),
  그래프: page([['섞기', run(charts, 21, 110), 300], ['섞기 2', run(charts, 22, 110), 300]]),
  누르기: page([['섞어 누르기', run(press, 31, 260), 300], ['섞어 누르기 2', run(press, 32, 260), 300]]),
  받는중: page([['차례로', run(waits), 300]])
};
