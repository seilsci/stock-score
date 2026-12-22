// 점수가 서버와 화면에서 같은지: 같은 월봉으로 시트 점수(apps-script/score.gs)와 화면의 점수 풀이(tools/pages/local.js — 목록·매매일지가 같이 씀)를 계산해 지표 35개와 점수를 견줌
// 언제: score.gs나 local.js의 지표·점수 식을 고친 뒤(2026-12-22 두 쪽에 따로 있던 화면 식을 한 곳으로 모으며 만듦). 학습 쪽 지표(tools/learn/3_build.js)를 바꾸면 둘도 같이 고치고 이 시험
// 쓰는 법: node tools/test/score_same.js   (저장소의 월봉 bars.json·모델 weights.json만 읽음, 바깥에 안 나감, 1초)
// 통과 기준: 마지막 줄 '모두 같음'. 다르면 종목·달·지표 이름과 두 값을 찍고 종료 코드 1
const fs = require('fs'), path = require('path'), vm = require('vm'), { gsFiles } = require('./mock'), ROOT = path.join(__dirname, '..', '..');
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/learn/result', f), 'utf8')), W = json('weights.json'), B = json('bars.json'), step = B._s || 2;
const srv = vm.createContext({ console }); gsFiles(path.join(ROOT, 'apps-script')).forEach(([n, c]) => vm.runInContext(c, srv, { filename: n }));
const page = vm.createContext({ console, W: null, G: null }); vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools/pages/local.js'), 'utf8'), page, { filename: 'local.js' });
if (step < 6) { console.log('월봉에 시가·고가·저가·거래량이 없음(_s=' + step + ')'); process.exit(1); }
// 트리 모델은 아직 채택 전이라 작은 가짜로: 지표마다 나무 하나(가운데 값에서 갈림)
const TREE = { feats: W.feats.map(p => ({ f: p.f, lo: p.lo, hi: p.hi, m: p.m })), init: 0.01, base: 0.01, pct: W.pct, trees: W.feats.map((p, i) => ({ f: [i, -1, -1], t: [p.m, 0, 0], l: [1, 0, 0], r: [2, 0, 0], v: [0, -0.004 * (i % 5), 0.006 * (i % 7)] })) };
let n = 0, scores = 0, bad = 0; const near = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
Object.keys(B).filter(y => y[0] !== '_').forEach((y, k) => {
  const all = []; for (let i = 0; i < B[y].length; i += step) all.push(B[y].slice(i, i + 6));
  const us = !/\.K[SQ]$/.test(y), etf = k % 5 === 0;
  [[all.length, 47], [all.length - 7, 47], [all.length, 75], [60, 60], [40, 47], [25, 47]].forEach(([e, len]) => {   // [끝, 달 수]: 시트가 쓰는 47달·일곱 달 앞·75달·딱 60달(60달 이평이 되기 시작)·짧은 종목·딱 25달
    const d = all.slice(Math.max(0, e - len), e); if (d.length < 25) return;
    const mon = d.map(x => ({ ym: x[0], open: x[1], high: x[2], low: x[3], close: x[4], vol: x[5] || 0 })), s = { market: us ? 'US' : 'KOSPI', type: etf ? 'etf' : 'stock' }, r = { '시장': s.market, '종류': s.type };
    const a = srv.feats_(mon, s), b = page.featsOf(d, r), diff = [...new Set(Object.keys(a).concat(Object.keys(b)))].filter(f => !near(a[f], b[f])); n++;
    if (diff.length) { if (bad++ < 5) console.log('지표 다름', y, d[d.length - 1][0], diff.slice(0, 4).map(f => f + ' 서버 ' + a[f] + ' · 화면 ' + b[f]).join(', ')); return; }
    [W, TREE].forEach(M => {
      srv.MODEL_ = M; page.W = W; page.G = M.trees ? M : null; const p = srv.scoreMonthly_(mon, s), q = page.explainFv(b, true).score; scores++;
      if (p !== q && bad++ < 5) console.log('점수 다름', M.trees ? '트리' : '선형', y, d[d.length - 1][0], '서버 ' + p + ' · 화면 ' + q);
    });
  });
});
if (!n) { console.log('견줄 월봉이 없음'); process.exit(1); }
console.log(bad ? '다름 ' + bad + '곳' : '모두 같음', '(월봉 ' + n + '묶음 × 지표 ' + Object.keys(page.FN).length + '개, 점수 ' + scores + '번)'); process.exit(bad ? 1 : 0);
