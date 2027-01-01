// 매매 시점 시험(tools/learn/timing.js와 그것을 쓰는 백테스트): ① 규칙 셈 — 확정가·LOC 체결·달 넘김·이평·다시 받을 때 ② --sim: 가짜 자료로 백테스트를 돌려 장부만 보고 현금을 따로 다시 셈, TIMING=old는 새 자료가 없는 것과 같은 결과
//   ③(--sim) 매매일지의 '시작 시점 바꾸기'(journal.html simulateFrom)를 첫 달부터 다시 셈한 것이 백테스트 장부와 같은지(새 시점·옛 시점 장부 모두)
// 언제: timing.js·7_backtest.js의 사고파는 부분(simulate·refitUs·fillOrders)이나 journal.html의 같은 부분(refitUs·fillBuys·simMonth)·8_bars.js를 고친 뒤(2027-01-01 사용자 "추천대로 주식 매매 시점 바꿔줘"로 시점을 바꾸며 만듦)
// 쓰는 법: node tools/test/timing_test.js [--sim]   (--eom <자료 폴더> = 시험은 안 하고 그 폴더에 가짜 매매 시점 값만 넣음, tools/dev/smoke.sh가 부름. 바깥에 안 나감. ① 0.1초, ②·③ 50초쯤) · 통과 기준: 마지막 줄 '모두 맞음'
/* global LED0, FIRST_YM, loadBars, loadCosts, simulateFrom */
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), LEARN = path.join(ROOT, 'tools', 'learn'), TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'timing-'));
let bad = 0; const ok = (nm, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) { bad++; console.log('✗ ' + nm + '\n   나온 값 ' + x + '\n   맞는 값 ' + y); } else console.log('✓ ' + nm); };
const day = s => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6)) / 1000 + 20 * 3600;
// 야후 일봉 답 꼴(미국 시차 −5시간)
const answer = L => ({ chart: { result: [{ meta: { gmtoffset: -18000 }, timestamp: L.map(x => day(String(x[0]))), indicators: { quote: [{ close: L.map(x => x[1]) }] } }] } });

// ① 규칙 셈
function rules() {
  const D = path.join(TMP, 'u'), cal = { 202611: [20261130, 1400], 202612: [20261230, 1450] };
  fs.mkdirSync(path.join(D, 'eom'), { recursive: true }); fs.writeFileSync(path.join(D, 'eom', '_cal.json'), JSON.stringify(cal)); process.env.DATA = D; delete process.env.TIMING;
  const TM = require(path.join(LEARN, 'timing.js')), { locFill, closeAt } = TM;
  const day1 = (f, g, ...k) => k.map(y => new Function(fs.readFileSync(path.join(ROOT, f), 'utf8').match(new RegExp('function ' + g + '\\(ym\\)[\\s\\S]*?\\n}'))[0] + ' return ' + g)()(y)), months = Array.from({ length: 120 }, (_, i) => (2026 + Math.floor(i / 12)) * 100 + i % 12 + 1), page = day1('tools/pages/local.js', 'dealDay', ...months);
  ok('매매일: 마지막 평일, 12월은 30일 앞', ['202611', '202612', '202701', '202702', '202705', '202712'].map(y => page[months.indexOf(+y)]), ['2026-11-30', '2026-12-30', '2027-01-29', '2027-02-26', '2027-05-31', '2027-12-30']);
  ok('매매일: 화면 = 서버(120달)', page, day1('apps-script/signal.gs', 'dealDay_', ...months.map(y => String(y).slice(0, 4) + '-' + String(y).slice(4))));
  ok('LOC 구매: 한도(+5%) 안이면 첫날 밤 종가', locFill(100, [105, 90], 'buy'), 105);
  ok('LOC 구매: 넘으면 그 종가를 기준으로 다음 밤에', locFill(100, [106, 111, 120], 'buy'), 111);
  ok('LOC 구매: 다섯 밤 모두 넘으면 취소', locFill(100, [106, 112, 118, 125, 132], 'buy'), null);
  ok('LOC 판매: 한도(−5%) 밖이면 다음 밤에', locFill(100, [94, 90], 'sell'), 90);
  ok('LOC 판매: 끝까지 밀리면 마지막 밤 종가', locFill(100, [94, 88, 82, 77, 72], 'sell'), 72);
  const rows = TM.eomRows(answer([[20261127, 10], [20261130, 11], [20261201, 12], [20261229, 20], [20261230, 21], [20261231, 22], [20270104, 23], [20270105, 24], [20270106, 25]]), cal);
  ok('확정가 = D 전날 종가, 체결 밤 = D부터 10거래일(해를 넘김)', rows, [[202611, 11, 10, [11, 12, 20, 21, 22, 23, 24, 25]], [202612, 22, 20, [21, 22, 23, 24, 25]]]);
  ok('그달 확정가가 없는(그달에 상장) 종목은 그달을 뺌', TM.eomRows(answer([[20261230, 21], [20261231, 22]]), cal), []);
  fs.writeFileSync(path.join(D, 'eom', 'AAA.json'), JSON.stringify(rows));
  const k = 2026 * 12 + 12, raw = new Map([[k - 1, 5.5], [k, 11]]), o = TM.usPx('AAA', raw);      // 월봉은 일봉의 절반 값(액면 조정이 다른 꼴)
  ok('월봉에 비율로 얹음: 판단 10 · 실제 11 · 산 값 10.5 · 평가 10.5', [o.m.get(k), o.a.get(k), o.buy.get(k), o.mk.get(k)], [10, 11, 10.5, 10.5]);
  ok('이평: 이번 달은 확정가, 지난달은 실제 달 종가', [closeAt(o, k, k), closeAt(o, k - 1, k)], [10, 5.5]);
  ok('한국·지수·다른 나라는 그대로', [TM.usPx('005930.KS', raw), TM.usPx('^GSPC', raw), TM.isUS('BRK-B')], [null, null, true]);
  const o9 = { m: new Map([[1, 100]]), nt: new Map([[1, [94, 90, 96, 99, 98, 97, 96]]]) };
  ok('판 것이 있으면 다음 밤부터: 직전 종가 90의 +5%를 넘는 96은 놓치고 그다음 밤 99에', TM.buyFrom(o9, 1, 2), { ref: 90, px: 99 });
  ok('판 것이 없으면 매매일 밤부터, 아직 안 온 밤이면 직전 종가', [TM.buyFrom(o9, 1, 0), TM.buyFrom(o9, 1, 7)], [{ ref: 100, px: 94 }, { ref: 96, px: 96 }]);
  fs.writeFileSync(path.join(D, 'eom', 'BBB.json'), JSON.stringify([[202612, 90, 100, [94, 90, 96, 99, 98, 97, 96]]])); const o2 = TM.usPx('BBB', new Map([[k, 90]]));
  ok('팔리는 밤: 첫째 밤 94는 한도(95) 아래라 둘째 밤 90에', [o2.sell.get(k), o2.sn.get(k)], [90, 1]);
  ok('환율 = D의 값', TM.fxD.get(k), 1450);
}

// 가짜 자료에 매매 시점 값을 붙임(확정가 ±3%, 밤마다 ±2.5%·가끔 ±15%)
function addEom(d) {
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, rd = f => JSON.parse(fs.readFileSync(path.join(d, f))), cal = {};
  for (let y = 2000; y <= 2100; y++) for (let m = 1; m <= 12; m++) cal[y * 100 + m] = [(y * 100 + m) * 100 + 28, Math.round((1000 + 300 * R()) * 100) / 100];
  fs.mkdirSync(path.join(d, 'eom')); fs.writeFileSync(path.join(d, 'eom', '_cal.json'), JSON.stringify(cal));
  for (const x of rd('lists.json')) {
    if (!/^[A-Z0-9\-]+$/.test(x.y)) continue;
    const o = rd('raw2/' + x.y + '.json').filter(q => q[4] > 0).map(q => { const conf = q[4] * (1 + (R() - .5) * .06), N = []; let v = conf; for (let i = 0; i < 10; i++) { v *= 1 + (R() - .5) * (R() < .1 ? .3 : .05); N.push(v); } return [q[0], q[4], conf, N]; });
    fs.writeFileSync(path.join(d, 'eom', x.y + '.json'), JSON.stringify(o));
  }
  const r = rd('rates.json'); for (const k in r) if (r[k].dgs10 != null) r[k].dgs10d = r[k].dgs10 + (R() - .5) * .1; fs.writeFileSync(path.join(d, 'rates.json'), JSON.stringify(r));
}
// 백테스트 한 번(장부까지만)
function backtest(d, env) {
  const E = { ...process.env, DATA: d, BT_START: '2011', BT_START_YM: '201101', BENCH_FROM: '201101', FD_P1: '1136073600', SEEDS: '2', NODE_NO_WARNINGS: '1', ...env }; for (let i = 3; i <= 14; i++) E['STAGE' + i] = '0';
  return new Promise(res => { let t = ''; const p = spawn('node', ['7_backtest.js'], { cwd: LEARN, env: E }); p.stdout.on('data', x => { t += x; }); p.stderr.on('data', x => { t += x; }); p.on('close', c => res({ c, t })); });
}
const ledger = d => JSON.parse(fs.readFileSync(path.join(d, 'ledger.json'))).months;
// 장부 검산: 앞달 현금 + 달러의 환율 변동 + 입금 + 판 돈 + 배당 − 산 돈 − 세금 − 환전 비용 = 이달 현금, 달러는 현금보다 많을 수 없음
function audit(M) {
  let cash = 0, usd = 0, fx = 0, off = 0, over = 0, later = 0, us = 0, held = 0; const sum = (L, k) => L.reduce((t, x) => t + x[k], 0);
  for (const ym of Object.keys(M).sort()) {
    const m = M[ym], want = cash + (fx ? usd * (m.fx - fx) : 0) + m.dep + sum(m.sells, 'amt') + sum(m.divs, 'net') - sum(m.buys, 'amt') - m.tax - m.finTax - (m.fxFee || 0);
    if (Math.abs(m.cash - want) > 60) { off++; if (off < 4) console.log('   ' + ym + ' 장부 ' + m.cash + ' · 다시 셈 ' + Math.round(want)); }
    cash = m.cash; usd = m.usd || 0; fx = m.fx; if (usd * fx > cash + 60) over++; if (usd > 1) held++; m.buys.forEach(b => { if (b.later) later++; if (b.us) us++; });
  }
  return { off, over, used: later > 0 && us > 0 && held > 0 };
}
// 사고판 밤 검산: 미국을 판 달의 미국 구매는 모두 팔린 다음 밤부터의 LOC 값이어야 하고(첫째 밤 값이면 틀림), 돈을 남겨 한 주를 더 살 수 있으면 틀림(달러로 사면 환전 비용이 안 들어 산 돈의 0.1%까지는 봐 줌). late = 둘째 밤부터 산 달 수, slow = 셋째 밤부터
function nights(d, M) {
  const E = {}, row = (y, ym) => (E[y] = E[y] || new Map(JSON.parse(fs.readFileSync(path.join(d, 'eom', y + '.json'))).map(r => [r[0], r]))).get(+ym), near = (a, b) => Math.abs(a / b - 1) < 1e-6; let wrong = 0, late = 0, slow = 0, idle = 0;
  for (const ym in M) {
    const S = M[ym].sells.filter(x => x.us), B = M[ym].buys.filter(x => x.us); if (!S.length || !B.length) continue; let from = 0;
    for (const x of S) { const [, , conf, N] = row(x.y, ym); let ref = conf, i = 0; while (i < 4 && N[i] < ref * 0.95) ref = N[i++]; if (!near(x.px, N[i])) wrong++; from = Math.max(from, i + 1); }
    late++; if (from > 1) slow++;
    for (const x of B) { const N = row(x.y, ym)[3]; let i = from; while (i < from + 5 && N[i] > N[i - 1] * 1.05) i++; if (i === from + 5 || !near(x.px, N[i])) wrong++; }
    if (+ym % 100 !== 4 && !M[ym].buys.some(x => !x.us) && !M[ym].skipped.length && B.every(x => near(x.px, row(x.y, ym)[3][from]))) { const left = M[ym].cash, cap = Math.min(...B.map(x => row(x.y, ym)[3][from - 1] * 1.05 * M[ym].fx / 0.997)), gap = B.reduce((t, x) => t + x.sh * (row(x.y, ym)[3][from - 1] * 1.05 - x.px) * M[ym].fx / 0.997, 0); if (left - gap > cap + B.reduce((t, x) => t + x.amt, 0) * 0.001) idle++; }
  }
  return { wrong, idle, late: late > 20, slow: slow > 0 };
}
// 화면에서: 장부 첫 달부터 기본 금액으로 다시 셈해 달마다 견줌. 종목·까닭은 똑같아야 하고 돈은 합계의 만분의 1까지(월봉 묶음의 비율을 일곱 자리로 줄여, 싼 주식 한 주가 갈리는 달이 있음)
async function inPage() {
  await new Promise(z => loadBars(() => loadCosts(z))); const A = LED0.months, B = simulateFrom(FIRST_YM).months, bad = [], who = (L, f) => L.map(f).sort().join(); let worst = 0;
  for (const ym in A) { const a = A[ym], b = B[ym], t = a.cash + a.holdVal; worst = Math.max(worst, Math.abs(b.cash + b.holdVal - t) / t); if (who(a.buys, x => x.y) !== who(b.buys, x => x.y) || who(a.sells, x => x.y + x.reason) !== who(b.sells, x => x.y + x.reason)) bad.push(ym); }
  return { months: Object.keys(A).length > 100, bad: bad.slice(0, 5), close: worst < 1e-4 };
}
// ③ 장부 d를 넣은 매매일지를 진짜 브라우저로 열어 견줌
async function journal(d, nm) {
  const w = path.join(d, 'web'), R = path.join(w, 'tools', 'learn'); fs.mkdirSync(R, { recursive: true }); execFileSync('node', ['8_bars.js'], { cwd: LEARN, env: { ...process.env, DATA: d }, stdio: 'ignore' });
  fs.readdirSync(ROOT).filter(f => /\.(html|js|css|json|svg|png|woff2)$/.test(f)).forEach(f => fs.copyFileSync(path.join(ROOT, f), path.join(w, f)));
  fs.copyFileSync(path.join(LEARN, 'costs.json'), path.join(R, 'costs.json')); fs.cpSync(path.join(LEARN, 'result'), path.join(R, 'result'), { recursive: true });
  ['bars', 'ledger', 'trades', 'divs', 'bench'].forEach(f => fs.copyFileSync(path.join(d, f + '.json'), path.join(R, 'result', f + '.json')));
  const { openPage, web } = require('./page'), s = await web(w), P = await openPage({}, { url: s.url + 'journal.html?x=0', now: '2027-01-05T10:00:00+09:00', flow: true });
  await P.p.waitForFunction(() => typeof LED0 !== 'undefined' && LED0 && FIRST_YM, null, { timeout: 30000 });
  ok('매매일지를 첫 달부터 다시 셈한 것 = 장부(' + nm + ')', await P.p.evaluate(inPage), { months: true, bad: [], close: true }); s.close(); await P.close();
}
// ② 가짜 자료 세 벌(새 시점 · TIMING=old · 새 자료 없음)로 백테스트를 돌려 견줌
async function sim() {
  const base = path.join(TMP, 'base'); fs.mkdirSync(base); execFileSync('tar', ['xzf', path.join(ROOT, 'tools/dev/fakedata.tgz'), '-C', base]);
  const dir = n => { const d = path.join(TMP, n); fs.cpSync(path.join(base, 'd'), d, { recursive: true }); return d; }, a = dir('new'), b = dir('old'), c = dir('none'); addEom(a); addEom(b);
  const r = await Promise.all([backtest(a, {}), backtest(b, { TIMING: 'old' }), backtest(c, {})]);
  ok('백테스트 셋 모두 끝까지 돎', r.map(x => x.c), [0, 0, 0]); r.forEach(x => { if (x.c) console.log(x.t.slice(-600)); });
  ok('새 시점 장부의 현금을 따로 셈한 것과 같음(달러·다음 날 산 한국 주식이 있는 장부)', audit(ledger(a)), { off: 0, over: 0, used: true });
  ok('미국을 판 달은 모두 팔린 다음 밤부터 삼(밤마다의 값으로 따로 셈)', nights(a, ledger(a)), { wrong: 0, idle: 0, late: true, slow: true });
  ok('TIMING=old = 새 자료가 없을 때', ledger(b), ledger(c));
  await journal(a, '새 시점'); await journal(c, '옛 시점');
}
const EOM = process.argv.indexOf('--eom');
(async () => { try { if (EOM > 0) return addEom(process.argv[EOM + 1]), void console.log('매매 시점 가짜 값을 넣음'); rules(); if (process.argv.includes('--sim')) await sim(); } catch (e) { bad++; console.log('✗ 오류 ' + (e.stack || e)); } finally { fs.rmSync(TMP, { recursive: true, force: true }); } console.log(bad ? `틀린 것 ${bad}` : '모두 맞음'); process.exit(bad ? 1 : 0); })();
