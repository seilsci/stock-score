// 서버 코드를 일부러 한 군데씩 틀리게 바꿔 시험이 잡아내는지, 시험이 아예 안 지나는 줄은 어디인지
// (가계부·할 일·항공권·주식·디코더 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사)
// 언제 썼나: 2026-12-22 사용자 "일부러 코드를 틀리게 바꿔 보고 시험이 잡아내는지도 확인해 줘". same_result.js가 '모두 같음'이어도 시험이 안 지나는 줄은 틀려도 모름
// 쓰는 법: ① node tools/test/mutate.js <household|todo|flight|stock|decoder> --cov   시험이 한 번도 안 지나는 줄만(빠름)
//          ② node tools/test/mutate.js <이름> [--n 400] [--seed 1] [--fn 함수,함수] [--file 파일] [--case 일,일]   한 군데씩 바꿔 봄(n = 몇 군데나, 0 = 전부. 400에 1분쯤)
// 하는 일: 비교 뒤집기(=== → !==, < → <=), && ↔ ||, + ↔ -, 숫자 하나 더하기, true ↔ false, ! 빼기, 부르는 줄(검사·저장본 버리기 등) 하나 빼기 → 그 자리를 지나는 일만 돌려 저장해 둔 결과(cases/<이름>.json)·규칙과 견줌
// 보는 법: '못 잡음' = 그 줄이 틀려도 시험이 통과함 → 그 길을 지나는 일을 cases/<이름>.js에 더함. 바꿔도 뜻이 같은 줄(예: 빈 목록이면 어차피 0)은 그대로 둠
// 통과 기준: 없음(보는 도구, 종료 코드 0). 새 함수를 만들었으면 --fn 그 함수로 '못 잡음'이 까닭 있는 것뿐인지 봄
const path = require('path'), R = require('./case_run'), M = require('./mock'), { words } = require('./gs_check');
const args = process.argv.slice(2), val = (f, d) => { const i = args.indexOf(f); return i < 0 ? d : args.splice(i, 2)[1]; }, flag = f => { const i = args.indexOf(f); return i >= 0 && !!args.splice(i, 1); };
const N = +val('--n', 400), SEED = +val('--seed', 1), FN = val('--fn', '').split(',').filter(Boolean), FILE = val('--file', ''), CASE = val('--case', '').split(',').filter(Boolean), COV = flag('--cov'), [NAME] = args, L = R.load(NAME);
if (!L) { console.error('사용법: node tools/test/mutate.js <' + R.names().join('|') + '> [--cov] [--n 400] [--fn 함수,…]'); process.exit(2); }
const K = L.K, SNAPS = R.readSnaps(L.snapFile), FILES = M.gsFiles(path.join(R.ROOT, K.dir)), CASES = CASE.length ? CASE : Object.keys(K.cases);

// ---------- 바꿀 자리 찾기 ----------
const SWAP = { '===': '!==', '!==': '===', '==': '!=', '!=': '==', '<=': '<', '>=': '>', '<': '<=', '>': '>=', '&&': '||', '||': '&&', '+': '-', '-': '+' }, OPS = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '=>', '++', '--', '+=', '-=', '*=', '/='];
function sites(src, file) {   // → [{file, fn, line, at, len, to, was}]
  const w = words(src), out = []; let fn = '', depth = 0, end = 0;
  const add = (x, len, to, was) => out.push({ file, fn: depth ? fn : '(맨 위)', line: x.line, at: x.at, len, to, was: was || src.substr(x.at, len) });
  for (let i = 0; i < w.length; i++) {
    const x = w[i], t = x.t, p = w[i - 1] ? w[i - 1].t : '', nx = w[i + 1] ? w[i + 1].t : '';
    if (depth === 0 && t === 'function' && /^[A-Za-z_$]/.test(nx)) fn = nx;
    if (t === '{') depth++; if (t === '}') depth--;
    if (x.at < end) continue;   // 앞에서 이미 본 기호의 뒷부분
    const op = OPS.find(o => src.startsWith(o, x.at)) || (/^[<>+\-!]$/.test(t) ? t : ''); if (op) end = x.at + op.length;
    if (op === '!') add(x, 1, '', '!'); else if (op === '+' || op === '-') { if (/^([\w$]+|\)|\])$/.test(p) && !/^(return|case|typeof|in|of)$/.test(p) && nx !== '""') add(x, 1, SWAP[op]); } else if (SWAP[op]) add(x, op.length, SWAP[op]);
    else if (t === 'true' || t === 'false') add(x, t.length, t === 'true' ? 'false' : 'true');
    else if (t === '0') { const n = /^(\d+)(?![\w.])/.exec(src.slice(x.at)); if (n) add(x, n[1].length, String(+n[1] + 1)); }
    // 부르는 줄 하나 빼기: 문장 처음의 이름(.이름)*( … );
    if (/^[A-Za-z_$]/.test(t) && !/^(if|for|while|switch|return|var|function|throw|try|catch|else|do|new|delete|typeof|case|break|continue)$/.test(t) && /^([;{}]|else|\))$/.test(p) && depth) {
      let j = i + 1; while (w[j] && w[j].t === '.' && w[j + 1]) j += 2; if (!w[j] || w[j].t !== '(') continue;
      let d = 0; for (; w[j]; j++) { if ('([{'.includes(w[j].t)) d++; else if (')]}'.includes(w[j].t) && !--d) break; } if (w[j + 1] && w[j + 1].t === ';') add(x, w[j + 1].at - x.at, 'void 0', src.slice(x.at, w[j + 1].at));
    }
  }
  return out;
}
const ALL = [].concat(...FILES.filter(f => !K.data || !K.data.test(f[0])).map(f => sites(f[1], f[0]))).filter(s => (!FN.length || FN.includes(s.fn)) && (!FILE || s.file.includes(FILE)));
ALL.forEach((s, i) => { s.i = i; });
const lineOf = s => { const src = FILES.find(f => f[0] === s.file)[1], a = src.lastIndexOf('\n', s.at) + 1, b = src.indexOf('\n', s.at), k = s.at - a, line = src.slice(a, b < 0 ? src.length : b); return (k > 70 ? '…' : '') + line.slice(Math.max(0, k - 70), k) + '⟦' + (s.was.length > 60 ? s.was.slice(0, 60) + '…' : s.was) + ' → ' + (s.to || '없음') + '⟧' + line.slice(k + s.len, k + s.len + 60); };

// ---------- 일꾼이 하는 일 ----------
let SES = null;
function cover(name) {   // 일 하나가 지나는 자리들(V8이 세어 줌). FILES.slice() = 새 서버로 돌게(다시 쓰는 서버는 맨 위 코드를 처음 한 번만 지나감)
  if (!SES) { SES = new (require('inspector').Session)(); SES.connect(); SES.post('Profiler.enable'); SES.post('Profiler.startPreciseCoverage', { callCount: true, detailed: true }); }
  SES.post('Profiler.takePreciseCoverage', () => { }); const t0 = Date.now(), r = R.run(K, FILES.slice(), name, { isNew: true, self: true }), ms = Date.now() - t0, bad = r.rule.concat(R.snapDiff(SNAPS[name], r, R.snapOf(r), [])); let got = [];
  SES.post('Profiler.takePreciseCoverage', (e, v) => { got = v.result.filter(s => /\.gs$/.test(s.url)); });
  const hit = new Set(); got.forEach(s => { const mine = ALL.filter(x => x.file === s.url), on = new Int32Array(mine.length); s.functions.forEach(f => f.ranges.forEach(g => mine.forEach((x, i) => { if (x.at >= g.startOffset && x.at < g.endOffset) on[i] = g.count; }))); mine.forEach((x, i) => { if (on[i]) hit.add(x.i); }); });
  return { hit: [...hit], ms, bad };
}
function tryOne(m) {   // 한 군데 바꾼 코드로 일들을 돌려 처음 걸리는 일을 줌
  const s = ALL[m.i], files = FILES.map(f => f[0] === s.file ? [f[0], f[1].slice(0, s.at) + s.to + f[1].slice(s.at + s.len)] : f);
  for (const name of m.cases) { let r; try { r = R.run(K, files, name, { isNew: true, self: true }); } catch (e) { return { by: name }; } if (r.rule.length || R.snapDiff(SNAPS[name], r, R.snapOf(r), []).length) return { by: name }; }
  return { by: '' };
}
const T0 = Date.now(), sec = () => ((Date.now() - T0) / 1000).toFixed(0) + '초';
R.pool(__filename, CASES, x => typeof x === 'string' ? cover(x) : tryOne(x), seen => {
  const bad = CASES.filter((c, i) => !seen[i].hit || seen[i].bad.length); if (bad.length) { console.error('안 바꾼 코드부터 결과가 달라요(same_result.js 먼저): ' + bad.join(' ') + ' ' + JSON.stringify(seen[CASES.indexOf(bad[0])]).slice(0, 300)); process.exit(1); }
  const by = ALL.map(() => []); seen.forEach((r, c) => r.hit.forEach(i => by[i].push(c))); const none = ALL.filter(s => !by[s.i].length), show = (list, head) => { const g = {}; list.forEach(s => (g[s.file + ' ' + s.fn] = g[s.file + ' ' + s.fn] || {})[s.line] = s); console.log(head); Object.keys(g).forEach(k => { console.log('  ' + k); Object.values(g[k]).forEach(s => console.log('    ' + s.line + ': ' + lineOf(s).trim())); }); };
  if (none.length) show(none, '시험이 안 지나는 줄(바꿀 자리 ' + none.length + '/' + ALL.length + '):');
  if (COV) { console.log('지나는 자리 ' + (ALL.length - none.length) + '/' + ALL.length + ' (' + Math.round((1 - none.length / ALL.length) * 100) + '%) · ' + sec()); process.exit(0); }
  let list = ALL.filter(s => by[s.i].length), seed = SEED; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
  if (N && list.length > N) list = list.map(s => [rnd(), s]).sort((a, b) => a[0] - b[0]).slice(0, N).map(a => a[1]).sort((a, b) => a.i - b.i);
  // 빨리 끝나고 그 자리만 보는(지나는 자리가 적은) 일부터
  const jobs = list.map(s => ({ i: s.i, cases: by[s.i].slice().sort((a, b) => seen[a].ms * seen[a].hit.length - seen[b].ms * seen[b].hit.length).map(c => CASES[c]) }));
  R.pool(__filename, jobs, null, got => {
    const live = list.filter((s, k) => got[k].by === ''), hang = got.filter(x => x.hang).length;
    if (live.length) show(live, '못 잡음(바꿔도 시험이 통과):');
    console.log('바꿔 본 곳 ' + list.length + ' · 잡음 ' + (list.length - live.length) + '(' + Math.round((1 - live.length / list.length) * 1000) / 10 + '%, 멈춰서 드러난 것 ' + hang + ') · 못 잡음 ' + live.length + ' · 안 지나는 자리 ' + none.length + '/' + ALL.length + ' · ' + sec()); process.exit(0);
  }, { limit: 15000, fresh: 40 });
}, {});
