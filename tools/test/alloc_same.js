// 구매 금액 나누기가 화면과 학습에서 같은지: 무작위 후보를 ① 매매일지·내 일지(journal.html eqAlloc) ② 백테스트(tools/learn/7_backtest.js eqPlain → 사는 셈)에 똑같이 주고 산 주 수를 견줌. 규칙 자체도 봄:
//   자리(최대 네 자리)가 남았는데 1주라도 더 살 수 있는 후보가 있으면 안 됨 · 산 것은 모두 1주 이상, 같은 회사는 하나, 쓴 돈 + 남은 돈 = 현금 · 안 산 까닭이 맞음 · 네 자리를 25만원(현금÷4)씩으로 다 채울 수 있으면 그 안에서 점수 순
// 언제: 두 곳 가운데 하나의 나누기 규칙을 고친 뒤(2026-12-29 사용자 "왜 4종목으로 안해?", "살수있는데 안사는건 모순이야"로 규칙을 바꾸며 만듦). page_fail.js의 내 일지 묶음이 부름
// 쓰는 법: node tools/test/alloc_same.js [판 수 = 20000]   (저장소 파일만 읽음, 1초) · 통과 기준: 마지막 줄 '모두 같음'. 다르면 그 판의 후보와 두 결과를 찍고 종료 코드 1
const fs = require('fs'), path = require('path'), vm = require('vm'), ROOT = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
// 파일에서 그 이름의 함수들만 떼어 옴(첫 줄 ~ 같은 들여쓰기의 닫는 줄)
function pull(src, heads) {
  return heads.map(h => { const i = src.indexOf(h); if (i < 0) throw new Error('못 찾음: ' + h); const a = src.lastIndexOf('\n', i) + 1, pad = src.slice(a, i), one = src.slice(a, src.indexOf('\n', a)), open = (one.replace(/\/\/ .*$/, '').match(/[{(]/g) || []).length - (one.replace(/\/\/ .*$/, '').match(/[})]/g) || []).length; return open > 0 ? src.slice(a, src.indexOf('\n' + pad + '}', a) + pad.length + 3) : one; }).join('\n');
}
const page = vm.createContext({}), learn = vm.createContext({});
vm.runInContext(pull(read('journal.html'), ['function eqCost(', 'function eqOne(', 'function eqLeast(', 'function eqTry(', 'function eqPick(', 'function eqSplit(', 'function eqMore(', 'function eqAlloc(']), page);
vm.runInContext(pull(read('tools/learn/7_backtest.js'), ['const eqKey = ', 'const eqLeast = ', 'const eqTry = ', 'const eqPick = ', 'const eqSplit = ', 'const eqPlain = ']) + '\nthis.eqPlain = eqPlain;', learn);
// 백테스트가 사는 셈(doBuys0): 고른 종목마다 몫만큼 정수 주 → 남은 돈은 몫에 가장 못 미친 종목부터 1주씩
function buy(E, cash, slots) {
  const Q = learn.eqPlain(E, cash, slots), sh = new Map(), basis = new Map();
  for (const e of E) { const q = Q.set.get(e.y); if (!q) continue; const n = Math.floor(Math.min(q.amt, cash) * (1 - e.fee) / e.pk); if (n < 1) continue; const a = n * e.pk / (1 - e.fee); sh.set(e.y, n); basis.set(e.y, a); cash -= a; }
  for (let g = 0; g < 500 && cash > 0; g++) { let b = null, bg = -Infinity; for (const e of E) { if (!sh.has(e.y)) continue; const a1 = e.pk / (1 - e.fee), gap = Q.set.get(e.y).amt - basis.get(e.y); if (cash >= a1 && gap > bg) { bg = gap; b = e; } } if (!b) break; const a1 = b.pk / (1 - b.fee); sh.set(b.y, sh.get(b.y) + 1); basis.set(b.y, basis.get(b.y) + a1); cash -= a1; }
  return E.map(e => sh.get(e.y) || 0);
}
// 규칙을 어긴 곳(없으면 '')
function wrong(E, cash, slots, A) {
  const cost = x => x.pk / (1 - x.fee), got = A.buys.map(q => q.e), used = new Set(got.map(x => x.co)), base = got.reduce((s, x) => s + cost(x), 0), spent = A.buys.reduce((s, q) => s + q.a, 0), no = A.skipped.concat(A.rest);
  if (used.size !== got.length) return '같은 회사를 둘 삼'; if (A.buys.some(q => !(q.sh >= 1) || q.sh % 1)) return '0주이거나 정수가 아님'; if (Math.abs(spent + A.left - cash) > 1e-3 || A.left < -1e-3) return '돈이 안 맞음';
  if (got.length + no.length !== E.length) return '후보가 빠짐'; if (got.length < slots && E.some(x => !used.has(x.co) && base + cost(x) <= cash - 1e-3)) return '자리가 남았는데 살 수 있는 후보를 안 삼';
  if (A.skipped.some(q => cost(q.e) < q.per - 1e-3)) return '1주 값이 더 작은데 비싸서 못 샀다고 함'; if (A.rest.some(q => q.co ? !used.has(q.e.co) : got.length < slots || E.indexOf(q.e) < E.indexOf(got[got.length - 1]))) return '안 산 까닭이 틀림';
  const easy = []; E.forEach(x => { if (easy.length < slots && cost(x) <= cash / slots * (1 - 1e-12) && !easy.some(y => y.co === x.co)) easy.push(x); }); return easy.length === slots && easy.some((x, i) => x !== got[i]) ? '고르게 채울 수 있는데 다른 종목을 삼' : '';
}
// 무작위 N판을 두 곳에 주고 견줌 → 다른 판 수. 1주 값은 현금의 0.1%~160%로 흩어(싼 것·몫보다 비싼 것·아예 못 사는 것이 섞이게), 회사 이름은 겹치게
function run(N) {
  let bad = 0, fill = 0, one = 0; const seen = [0, 0, 0, 0, 0];
  for (let t = 0; t < N; t++) {
    const r = Math.random, cash = r() < .05 ? 0 : Math.round(10 ** (4 + r() * 4)), E = Array.from({ length: Math.floor(r() * 12) }, (_, i) => ({ y: 'y' + i, pk: cash * 10 ** (-3 + r() * 3.2) + 1, fee: r() < .5 ? .003 : .00015, co: 'c' + Math.floor(r() * 10) })), A = page.eqAlloc(E, cash, 4), why = wrong(E, cash, 4, A), a = E.map(e => { const q = A.buys.find(q => q.e === e); return q ? q.sh : 0; }), b = buy(E, cash, 4);
    seen[A.buys.length]++; one += A.buys.filter(q => q.one).length; fill += A.buys.some(q => q.one) ? 1 : 0;
    if (why || a.join() !== b.join()) { if (bad++ < 3) console.log(why || '화면과 학습이 다름', JSON.stringify({ cash, E: E.map(x => [Math.round(x.pk), x.co]), 화면: a, 학습: b })); }
  }
  console.log('견준 판 ' + N + ' · 산 종목 수 0~4개인 판 ' + seen.join('·') + ' · 1주만 산 종목이 낀 판 ' + fill); return bad;
}
module.exports = run;
if (require.main === module) { const bad = run(+process.argv[2] || 20000); console.log(bad ? '다름 ' + bad : '모두 같음'); process.exit(bad ? 1 : 0); }
