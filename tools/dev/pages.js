// 화면을 고친 뒤 올리기 전 점검: 저장소 파일을 작은 http 서버로 열어 페이지마다 화면 오류 0·못 받은 파일 0·주요 요소가 있는지
// 언제: 화면을 고친 뒤 올리기 전
// 쓰는 법: node tools/dev/pages.js [폭=412] [페이지 …]   기본 index.html journal.html backtest.html. SHOT=/경로 이면 페이지마다 그림도
// 자료는 실제 웹 앱(script.google.com)에서 읽기만(GET) 받음 — 쓰기·방문 집계는 막음. 서버·자료가 안 될 때의 시험은 tools/test/page_fail.js(가짜 서버)
// 통과 기준: 공통 화면 코드·판 번호가 맞고(page_ver.py --check) 페이지마다 'ok', 종료 코드 0
const path = require('path'), { spawnSync } = require('child_process'), { web, look, end } = require('../test/page'), ROOT = path.join(__dirname, '..', '..');
const [w, ...ps] = process.argv.slice(2), W = +w || 412, PAGES = ps.length ? ps : ['index.html', 'journal.html', 'backtest.html'];
const MUST = { 'index.html': ['#hint', '#L .row'], 'journal.html': ['.tk'], 'backtest.html': ['.bt-sub', '.mb i'] };   // 있어야 할 요소(#L .row = 종목 줄, .tk = 자료를 받아 그리고 tk.js까지 돈 것)
(async () => {
  // 공통 화면 코드·판 번호(새 판 자동 갱신) 먼저: 고치고 page_ver.py를 안 돌렸으면 실패(열린 폰 화면이 새 판을 못 받음)
  if (spawnSync('python3', ['-B', 'tools/pages/page_ver.py', '--check', ...PAGES], { cwd: ROOT, stdio: 'inherit' }).status) { console.log('틀림 공통 코드·판 번호 → python3 tools/pages/page_ver.py ' + PAGES.join(' ')); process.exit(1); }
  const s = await web(ROOT), bad = await Promise.all(PAGES.map(p => look(s, p, { width: W, must: MUST[p], pass: /^https:\/\/script\.google(usercontent)?\.com\//, max: 30000, shot: process.env.SHOT && path.join(process.env.SHOT, p.replace(/\W/g, '_') + '.png') })));
  PAGES.forEach((p, i) => console.log((bad[i].length ? '틀림 ' : 'ok   ') + p + ' (폭 ' + W + ')' + (bad[i].length ? ' ' + bad[i].join(' | ') : ''))); await end(bad.some(b => b.length) ? 1 : 0);
})();
