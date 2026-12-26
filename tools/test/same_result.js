// 서버 코드를 고친 뒤 예전과 같은 결과를 내는지: 같은 일을 옛 폴더·새 폴더로 돌려 응답·시트 전체·속성·자동 실행을 비교하고 시트 호출 수를 나란히 찍음
// (가계부·할 일·항공권·주식·디코더 서버 공통 — 원본은 household-ledger, 다른 저장소에는 common_sync.py가 복사. 일 목록은 저장소마다 tools/test/cases/<이름>.js)
// 언제 썼나: 2026-12-17 대출 저장을 한 번 읽기·한 번 쓰기로 고칠 때, 2026-12-22 서버를 공통 파일(apps-common/)·역할별 파일로 나눌 때(API 함수 전부 + 틀린 값 넣기)
// 쓰는 법: ① 고친 뒤 늘(push 전 훅·PR 점검이 돌림): node tools/test/same_result.js - <household|todo|flight|stock|decoder> [일 이름…]
//             저장해 둔 결과(cases/<이름>.json)와 같은지 + 파일을 거꾸로 읽혀도 같은지 + 아래 규칙. 일부러 바꿔서 달라졌으면 ②로 무엇이 달라졌는지 본 뒤 끝에 --save를 붙여 새로 적고 같은 커밋에
//          ② 옛것과 자세히: git archive origin/main | tar x -C <빈 폴더> 뒤 → node tools/test/same_result.js <그 폴더> <이름> [일 이름…] -v
//          ③ 시트를 몇 번 부르나: --req = 요청(함수)별 '읽기 · 칸 직접 읽기 · 쓰기 · flush · 저장본 · 속성' 표(①이면 지금, ②면 옛 → 새), --from = 걸음마다 어느 코드 줄이 불렀는지
//          옵션 -v = 다른 곳을 모두 찍음, --calls = 일마다 호출 수도 찍음, --show = 걸음마다 새 서버의 답을 짧게 찍음(시험이 뜻한 길을 지나는지)
// ①에서 보는 규칙: 코드 오류(없는 이름·빈 값 읽기)가 없음, 잠금이 풀리고 겹쳐 잡지 않음, 일 목록의 after(일 끝·시트에서 고친 뒤마다: 저장본 = 새로 계산한 것 등)·step(걸음마다 돌려준 값이 시트와 같은지)
//          Sheets API가 안 될 때의 기존 방식도 같은 결과(견주는 쪽을 API 장애로 돌림), 걸음마다 시트·저장본·속성을 부른 수가 적어 둔 기준(.json 넷째 칸)보다 늘지 않음(2026-12-22 사용자 "요청별 횟수를 시험에 기준값으로")
//          화면이 부르는 함수(main.gs api_ 목록)마다 일이 하나는 있음(시험 없이 새 함수를 올리지 않게)
//          늘어난 것이 꼭 필요하면 까닭을 코드 그 줄에 적고 --save, 줄었으면 --save로 기준을 낮춤
//          기존 방식(setValues)은 글자 '12'·'2026-12-31'이 숫자·날짜로 바뀌어 들어감 → ①의 시트 견주기는 그렇게 바뀐 뒤의 값으로(읽는 쪽이 둘 다 알아듣는지는 걸음마다의 답으로 봄)
// 통과 기준: 마지막 줄 '모두 같음'(종료 코드 0). ②에서 일부러 바꾼 것은 '다름'으로 나옴 → 하나하나 뜻한 변경인지 보고 notes에 적음
const fs = require('fs'), path = require('path'), R = require('./case_run'), M = require('./mock');
const args = process.argv.slice(2), flag = f => { const i = args.indexOf(f); if (i < 0) return false; args.splice(i, 1); return true; };
const VERB = flag('-v'), CALLS = flag('--calls'), SHOW = flag('--show'), SAVE = flag('--save'), REQ = flag('--req'), FROM = flag('--from'), [OLD0, NAME, ...ONLY] = args, SELF = OLD0 === '-', OLD = SELF ? R.ROOT : OLD0, L = R.load(NAME);
if (!OLD || !L || !fs.existsSync(OLD)) { console.error('사용법: node tools/test/same_result.js <- 또는 옛 저장소 폴더> <' + R.names().join('|') + '> [일 이름…]'); process.exit(2); }
const K = L.K, SNAPS = SELF ? R.readSnaps(L.snapFile) : {}, OLD_FILES = M.gsFiles(path.join(OLD, K.dir)), NEW_FILES = M.gsFiles(path.join(R.ROOT, K.dir));
const kindOf = l => /^시트에서 고침/.test(l) ? '시트에서 손으로 고침(onEdit)' : (/^[A-Za-z_]\w*/.exec(l) || [l])[0];   // 걸음 이름 → 부른 함수
const keys = ['apiBatchGet', 'apiGet', 'apiWrite', 'ssRead', 'ssWrite', 'ssFmt', 'ssRow', 'flush', 'cacheGet', 'cachePut', 'prop', 'fetch'];
// 일 하나를 옛·새로 돌려 견줌 → {log: 찍을 줄, bad, C: [옛, 새] 호출 수, req: 걸음마다 [요청, 옛 횟수, 새 횟수], news: 저장할 결과, fewer: 기준보다 줄어든 걸음}
function check(nm) {
  const a = R.run(K, OLD_FILES, nm, { reverse: SELF, self: SELF, down: SELF && !/midRead/.test(K.cases[nm].run) }), b = R.run(K, NEW_FILES, nm, { isNew: true, self: SELF, from: FROM }), out = b.rule.slice(), fewer = [], log = [], news = SELF ? R.snapOf(b) : null;   // ①의 견주는 쪽: 파일을 거꾸로 읽히고 API 장애(읽는 중에 끼어드는 일은 API로만)
  if (SELF && !SAVE) out.push(...R.snapDiff(SNAPS[nm], b, news, fewer));
  const sa = a.steps, sb = b.steps; for (let i = 0; i < Math.max(sa.length, sb.length); i++) R.diff((sa[i] || [])[1], (sb[i] || [])[1], ['[' + ((sa[i] || sb[i])[0]) + ']'], out);
  const seen = (t, u) => { const o = {}; for (const n in t) if (JSON.stringify(t[n]) !== JSON.stringify(u[n])) o[n] = SELF ? t[n].map(r => Array.from(r, x => M.norm(M.look(x)))) : t[n]; return o; };   // 다른 탭만
  R.diff(seen(a.tabs, b.tabs), seen(b.tabs, a.tabs), ['시트'], out); R.diff(a.P, b.P, ['속성'], out); R.diff(a.T, b.T, ['자동 실행'], out); R.diff(a.mails, b.mails, ['메일'], out); R.diff(a.alerts, b.alerts, ['알림'], out); R.diff(a.notes, b.notes, ['기록'], out);
  const how = K.cases[nm].opt || {}, tag = K.cases[nm].tag ? ' · ' + K.cases[nm].tag : how.noApi || how.apiDown ? ' · API 장애 때' : how.apiLost ? ' · 답을 못 받았을 때' : how.spare < 2 ? ' · 시트 줄 모자랄 때' : '';   // 표에서 보통 때와 나눔
  const bad = !!(out.length || sb.some(s => s[0] === '시험이 멈춤'));
  log.push((bad ? '✖ ' : '✔ ') + nm.padEnd(16) + ' ' + sb.length + '걸음' + (out.length ? ' · 다름 ' + out.length : '') + (CALLS ? ' | ' + keys.map(k => a.C[k] + '→' + b.C[k]).join(' ') : ''));
  if (SHOW) sb.forEach(s => log.push('     ' + s[0].slice(0, 100) + ' ⇒ ' + JSON.stringify(s[1] && s[1].v !== undefined ? s[1].v : s[1]).slice(0, 170)));
  if (FROM) sb.forEach(s => { log.push('     ' + s[0].slice(0, 90) + ' [' + (s[2] || []).join(' ') + ']'); (s[3] || []).forEach(w => log.push('         ' + w)); });
  out.slice(0, VERB ? 60 : 4).forEach(x => log.push('     ' + x.slice(0, VERB ? 600 : 260)));
  return { log, bad, C: [a.C, b.C], req: sb.map((s, i) => [kindOf(s[0]) + tag, sa[i] ? sa[i][2] || R.CNT.map(() => 0) : null, s[2] || R.CNT.map(() => 0)]), news, fewer: fewer.length };
}
const names = ONLY.length ? ONLY : Object.keys(K.cases), t0 = Date.now(), no = names.find(nm => !K.cases[nm]);
if (no) { console.error('없는 일: ' + no + ' (있는 것: ' + Object.keys(K.cases).join(' ') + ')'); process.exit(2); }
R.pool(__filename, names, check, report, { per: 8 });   // 일이 많으면 나눠서 동시에(서로 시트를 안 나눠 씀). 찍는 차례는 늘 일 목록 차례
function report(all) {
  let bad = 0, fewer = 0; const sum = [{}, {}], REQS = {}, NEWS = {};
  names.forEach((nm, i) => {
    const r = all[i]; if (r.crash) { console.log('✖ ' + nm + ' 시험 도구가 멈춤: ' + r.crash); bad++; return; }
    r.log.forEach(l => console.log(l)); if (r.bad) bad++; fewer += r.fewer; if (r.news) NEWS[nm] = r.news;
    keys.forEach(k => sum.forEach((s, j) => { s[k] = (s[k] || 0) + r.C[j][k]; }));
    r.req.forEach(q => { const g = REQS[q[0]] || (REQS[q[0]] = [[], []]); if (q[1]) g[0].push(q[1]); g[1].push(q[2]); });
  });
  const API = SELF && !ONLY.length && /function api_\(\) *\{([^]*?)\n\}/.exec(NEW_FILES.map(f => f[1]).join('\n'));
  const none = API ? [...new Set(API[1].replace(/\/\/.*/g, '').match(/\b\w+(?=\s*:)/g))].filter(k => !Object.keys(REQS).some(q => q.split(' ')[0] === k)) : [];
  if (none.length) { console.log('✖ 시험 일이 없는 함수: ' + none.join(' ') + ' → tools/test/cases/' + NAME + '.js에 일을 하나씩'); bad++; }
  if (REQ) {   // 요청별 표: 그 함수를 부른 걸음 가운데 가장 많을 때(보통 = 가운데 값)
    const mid = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)], cell = (g, i) => { const f = z => z.length ? mid(z.map(x => x[i])) + '/' + Math.max(...z.map(x => x[i])) : '-'; return (SELF ? '' : f(g[0]) + ' → ') + f(g[1]); };
    console.log('| 요청 | 걸음 | ' + R.CNT.join(' | ') + ' |  (보통/가장 많을 때' + (SELF ? '' : ', 옛 → 새') + ')\n|---|---' + R.CNT.map(() => '|---').join('') + '|');
    Object.keys(REQS).sort().forEach(k => console.log('| ' + k + ' | ' + REQS[k][1].length + ' | ' + R.CNT.map((x, i) => cell(REQS[k], i)).join(' | ') + ' |'));
  }
  if (SAVE && SELF) {   // 규칙에 걸린 일이 있으면 적지 않음
    if (bad) console.log('걸린 일이 있어 저장해 둔 결과를 바꾸지 않음');
    else { const all = {}; Object.keys(K.cases).forEach(k => { const v = NEWS[k] || SNAPS[k]; if (v) all[k] = v; }); const ch = Object.keys(NEWS).filter(k => JSON.stringify(NEWS[k]) !== JSON.stringify(SNAPS[k]));
      fs.writeFileSync(L.snapFile, '{\n' + Object.keys(all).map(k => JSON.stringify(k) + ': ' + JSON.stringify(all[k])).join(',\n') + '\n}\n'); console.log('저장해 둔 결과를 새로 적음: ' + (ch.join(' ') || '바뀐 것 없음')); }
  }
  console.log('시트 호출 합계(옛 → 새): API 읽기 ' + ['apiBatchGet', 'apiGet'].map(k => sum[0][k] + '→' + sum[1][k]).join('·') + ' · API 쓰기 ' + sum[0].apiWrite + '→' + sum[1].apiWrite + ' · 한 칸씩 읽기 ' + sum[0].ssRead + '→' + sum[1].ssRead + ' · 한 칸씩 쓰기 ' + sum[0].ssWrite + '→' + sum[1].ssWrite + ' · 서식 ' + sum[0].ssFmt + '→' + sum[1].ssFmt + ' · 줄 ' + sum[0].ssRow + '→' + sum[1].ssRow + ' · flush ' + sum[0].flush + '→' + sum[1].flush + ' · 캐시 ' + (sum[0].cacheGet + sum[0].cachePut) + '→' + (sum[1].cacheGet + sum[1].cachePut) + ' · 속성 ' + sum[0].prop + '→' + sum[1].prop);
  if (fewer && !SAVE) console.log('구글을 부른 수가 기준보다 줄어든 걸음 ' + fewer + '개 → --save로 기준을 낮춰 두기');
  console.log((bad ? '다름 ' + bad + '/' + names.length + '개' : '모두 같음 (' + names.length + '가지)') + ' · ' + ((Date.now() - t0) / 1000).toFixed(1) + '초');
  process.exitCode = bad ? 1 : 0; process.exit();
}
