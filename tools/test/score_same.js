// 점수가 서버·화면·학습 세 곳에서 같은지: 같은 월봉으로 ① 시트 점수(apps-script/score.gs) ② 화면의 점수 풀이(tools/pages/local.js — 목록·매매일지가 같이 씀) ③ 학습 쪽 지표(tools/learn/3_build.js)와 점수 식(ml.js)을 계산해 지표와 점수를 견줌
// 언제: 셋 가운데 하나의 지표·점수 식을 고친 뒤(2026-12-22 화면 식을 한 곳으로 모으며 만들고, 같은 날 학습 쪽도 넣음 — 사용자 "3_build.js이 서버·화면과 같은 답을 내는지 견주는 시험"). 모델을 새로 올린 뒤에도(아래 APART)
// 쓰는 법: node tools/test/score_same.js   (저장소의 월봉 bars.json·모델 weights.json만 읽음, 바깥에 안 나감, 약 3초). 학습은 안 돌림 — 3_build.js(지표 표 만들기)만 임시 폴더에서
// 통과 기준: 마지막 줄 '모두 같음'. 다르면 종목·달·지표 이름과 두 값을 찍고 종료 코드 1
const fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm'), cp = require('child_process'), { gsFiles } = require('./mock'), ROOT = path.join(__dirname, '..', '..');
const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/learn/result', f), 'utf8')), W = json('weights.json'), B = json('bars.json'), step = B._s || 2, STOCKS = Object.keys(B).filter(y => y[0] !== '_' && !y.endsWith('*'));      // '종목*'은 월봉이 아니라 매매 시점 값(8_bars.js)
const srv = vm.createContext({ console }); gsFiles(path.join(ROOT, 'apps-script')).forEach(([n, c]) => vm.runInContext(c, srv, { filename: n }));
const page = vm.createContext({ console, W: null, G: null }); vm.runInContext(fs.readFileSync(path.join(ROOT, 'tools/pages/local.js'), 'utf8'), page, { filename: 'local.js' });
if (step < 6) { console.log('월봉에 시가·고가·저가·거래량이 없음(_s=' + step + ')'); process.exit(1); }
// 트리 모델은 아직 채택 전이라 작은 가짜로: 지표마다 나무 하나(가운데 값에서 갈림)
const TREE = { feats: W.feats.map(p => ({ f: p.f, lo: p.lo, hi: p.hi, m: p.m })), init: 0.01, base: 0.01, pct: W.pct, trees: W.feats.map((p, i) => ({ f: [i, -1, -1], t: [p.m, 0, 0], l: [1, 0, 0], r: [2, 0, 0], v: [0, -0.004 * (i % 5), 0.006 * (i % 7)] })) };
let n = 0, scores = 0, bad = 0; const near = (a, b) => a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
STOCKS.forEach((y, k) => {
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

// ---------- 학습(3_build.js) ----------
// 일부러 다른 지표. 모델에 들어가면 점수가 어긋나므로 그때는 실패: 지수 셋은 서버·화면이 0으로 둠 · c_ma60은 60달이 안 된 종목일 때 학습은 빈 값, 서버·화면은 12달 평균으로 셈
const APART = ['idx_above', 'idx_slope', 'idx_ret12', 'c_ma60'], T = fs.mkdtempSync(path.join(os.tmpdir(), 'score-')), months = {};
STOCKS.forEach(y => { const a = months[y] = []; for (let i = 0; i < B[y].length; i += step) a.push(B[y].slice(i, i + 6)); });
// 이상한 가짜 종목: 값이 안 움직이다 튀는 것(시=고=저=종), 거래가 없던 것, 달이 건너뛴 것, 이제 막 25~61달 된 것
const ym = k => 202000 + Math.floor(k / 12) * 100 + k % 12 + 1, fake = (y, len, f) => { months[y] = Array.from({ length: len }, (_, k) => f(k, ym(k))).filter(Boolean); };
fake('FLAT', 70, (k, m) => { const c = k % 26 < 25 ? 100 : 130 + k; return [m, c, c, c, c, 1000]; }); fake('NOVOL', 60, (k, m) => { const c = 100 - 20 * Math.sin(k / 3); return [m, c - 1, c + 4, c - 5, c, k % 20 < 15 ? 0 : 500]; });
fake('GAP', 80, (k, m) => { const c = 50 + 12 * Math.sin(k / 4); return k % 9 === 4 ? null : [m, c, c + 2, c - 2, c, 70 + k]; }); [26, 30, 45, 59, 60, 61, 62].forEach(len => fake('NEW' + len, len, (k, m) => { const c = 40 + 9 * Math.sin((k - len) / 5 + 1.2); return [m, c - .5, c + 1, c - 1, c, 10 + k % 7]; }));
fs.mkdirSync(path.join(T, 'raw2')); const list = Object.keys(months).map((y, k) => ({ y, name: y, mk: /\.KS$/.test(y) ? 'KOSPI' : /\.KQ$/.test(y) ? 'KOSDAQ' : 'US', type: k % 5 ? 'stock' : 'etf' }));
list.forEach(x => fs.writeFileSync(path.join(T, 'raw2', x.y.replace(/[^A-Za-z0-9.\-]/g, '_') + '.json'), JSON.stringify(months[x.y]))); fs.writeFileSync(path.join(T, 'lists.json'), JSON.stringify(list));
const run = cp.spawnSync('node', [path.join(ROOT, 'tools/learn/3_build.js')], { env: { PATH: process.env.PATH, DATA: T, MIN_YM: '190001' }, encoding: 'utf8' }); process.env.DATA = T;
const { z, score } = require('../learn/ml'), csv = run.status ? [] : fs.readFileSync(path.join(T, 'events.csv'), 'utf8').split('\n'), head = (csv[0] || '').split(','), at = f => head.indexOf(f), names = Object.keys(page.FN).filter(f => !APART.includes(f)); fs.rmSync(T, { recursive: true, force: true });
if (csv.length < 1000 || names.some(f => at(f) < 0)) { console.log('학습 지표 표를 못 만듦:', String(run.stderr).slice(0, 300) || csv.length + '줄', names.filter(f => at(f) < 0).join(' ')); process.exit(1); }
const apart = W.feats.map(p => p.f).filter(f => APART.includes(f)); if (apart.length) { bad++; console.log('모델에 서버·화면이 다르게 세는 지표가 들어감:', apart.join(', ')); }
const by = Object.fromEntries(list.map(x => [x.y, x])), P = W.feats.map((p, j) => Object.assign({ j }, p)), w = [W.b].concat(W.feats.map(p => p.w)), near5 = (a, b) => Math.abs(a - b) <= 1.01e-5 * Math.max(1, Math.abs(a)); let ev = 0;
const rank = raw => { let k = W.pct.findIndex(x => x >= raw); if (k < 0) k = W.pct.length - 1; return Math.round(k / (W.pct.length - 1) * 100); };   // 학습 표본 가운데 몇 % 자리인지
csv.slice(1).forEach(line => {
  const v = line.split(','), s0 = by[v[0]], all = months[v[0]], i = all.findIndex(x => x[0] === +v[1]), mon = all.slice(0, i + 1).map(x => ({ ym: x[0], open: x[1], high: x[2], low: x[3], close: x[4], vol: x[5] || 0 })), s = { market: s0.mk, type: s0.type }, a = srv.feats_(mon, s); ev++;
  const diff = names.filter(f => !near5(a[f], +v[at(f)])); if (diff.length) { if (bad++ < 5) console.log('학습 지표 다름', v[0], v[1], diff.slice(0, 4).map(f => f + ' 서버 ' + a[f] + ' · 학습 ' + v[at(f)]).join(', ')); return; }
  const raw = score(w, z({ x: P.map(p => v[at(p.f)] === '' ? null : +v[at(p.f)]) }, P)); srv.MODEL_ = W; const p = srv.scoreMonthly_(mon, s); scores++;
  if (p !== rank(raw) && p !== rank(raw - 2e-5) && p !== rank(raw + 2e-5) && bad++ < 5) console.log('학습 점수 다름', v[0], v[1], '서버 ' + p + ' · 학습 ' + rank(raw));   // 표의 지표가 다섯째 자리까지라 딱 경계인 값은 한 칸 옆까지
});
console.log(bad ? '다름 ' + bad + '곳' : '모두 같음', '(서버 = 화면: 월봉 ' + n + '묶음 × 지표 ' + Object.keys(page.FN).length + '개 · 서버 = 학습: 돌파 ' + ev + '번 × 지표 ' + names.length + '개 · 점수 ' + scores + '번)'); process.exit(bad ? 1 : 0);
