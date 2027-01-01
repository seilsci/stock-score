#!/usr/bin/env node
// 올리기 전 점검: Claude Code 훅(PreToolUse·Bash) + GitHub PR 점검(--ci). 10곳 같은 파일 — household-ledger에서 고치고 `python3 tools/dev/common_sync.py --apply`로 복사.
// 언제: 2026-12-17 사용자 "화면 고치면 자동으로 점검 도는 훅도 만들어줘"(git push·ship.sh 직전), 2026-12-20 "걸어줘", "전체가 다 필요한데"(PR마다, .github/workflows/precheck.yml).
// 차례: ① 어느 저장소의 push인지 → ② 올릴 변경의 파일 목록 → ③ 공통 파일 복사본이 원본과 다르거나 문서가 없는 파일을 가리키면 막음 → ④ 바뀐 파일 하나하나(filecheck.js: 문법·이름·줄 끝 …, 모든 저장소)와
//   RULES에서 그 파일에 걸리는 점검만 동시에 → ⑤ 하나라도 실패하면 push를 막음(종료 2 → Claude가 보고 고침).
//   main에 올릴 때는 main과 다른 파일 전부, 작업 브랜치에 올릴 때는 지난번 통과한 커밋 뒤에 바뀐 파일만(2026-12-23 사용자 "단계가 끝날 때마다 작업 브랜치에 올려 줘").
//   통과한 변경은 git 폴더의 precheck_ok에 적어 두 번 돌리지 않음(점검이 바뀌면 처음부터). 필요한 프로그램이 이 컴퓨터에 없으면 경고만 하고 막지 않음(PR 점검에서는 실패).
// 쓰는 법: node .claude/hooks/precheck.js --all    → 이 저장소의 점검을 모두 돌림(올리기 전에 손으로 볼 때)
//          node .claude/hooks/precheck.js --list   → 이 저장소의 점검과, 지금 main에 올리면 걸리는 것
//          node .claude/hooks/precheck.js --ci     → PR에서 바뀐 파일(HEAD^1과 다른 것)에 걸리는 점검을 돌림
//   훅 흉내: echo '{"tool_input":{"command":"git push origin HEAD:main"},"cwd":"'$PWD'"}' | node .claude/hooks/precheck.js; echo $?   (0 = 통과·해당 없음, 2 = 막음)
const { execSync, spawnSync, spawn } = require('child_process');
const fs = require('fs'), path = require('path'), crypto = require('crypto');

// 저장소 → [바뀐 파일 정규식, 점검 명령(bash), 이름, 필요한 것(playwright · php · 파이썬 꾸러미 '불러올 이름[:설치 이름]')]. 통과 기준은 그 시험 파일 머리에.
// 새 시험을 만들면 여기에 넣음 — 안 넣으면 훅도 PR 점검도 그 시험을 안 돌리고 통과함(2026-12-23)
const GS = /^((apps|sheet)-[a-z]+\/.*\.gs$|tools\/test\/(cases\/|(mock|case_run|same_result|gs_check|make_sample)\.js))/;   // 서버 코드와 그 시험 도구
const SHEET = /^(sheet-[a-z]+\/.*\.gs$|tools\/test\/(cases\/(gauntlet|carhunt)|(mock|case_run|same_result|sheet_kit)\.js))/;   // 웹 앱 없는 시트 코드(건틀릿·카헌트)와 그 시험
const PAGE = /^(apps-script\/Index\.html|apps-common\/|tools\/pages\/(?!ship)|tools\/test\/(mock|page|make_sample|smoke|page_fail|page_open)\.js)/;
const MAKE = [/^(apps-script\/Index\.html$|tools\/(pages\/|test\/build_test))/, 'node tools/test/build_test.js', '화면 만들기·올리기 도구와 만든 화면의 이름(build_test)'];
const PW = 'playwright';
const RULES = {
  'household-ledger': [
    [PAGE, 'node tools/test/smoke.js', '실제 화면 파일로 smoke(화면 오류 0)', PW],
    [PAGE, 'node tools/test/page_fail.js', '서버가 안 될 때의 화면(page_fail)', PW],
    [PAGE, 'node tools/test/page_open.js', '열기·다시 열기·돌아오기(page_open)', PW],
    [/^tools\/(pages\/common|test\/(page|pages_common)\.js$)/, 'if [ -d ../stock-score ]; then node tools/test/pages_common.js; else echo "옆에 다른 저장소가 없어 건너뜀"; fi', '여덟 쪽의 공통 화면 규칙(pages_common)', PW],
    MAKE,
    [GS, 'node tools/test/gs_check.js', '서버 파일끼리 이름 겹침(gs_check)'],
    [GS, 'node tools/test/same_result.js - household', '가계부 서버가 저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
    [GS, 'node tools/test/same_result.js - todo', '할 일 서버가 저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
    [SHEET, 'node tools/test/same_result.js - gauntlet && node tools/test/same_result.js - carhunt', '건틀릿·카헌트 시트 코드가 저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
    [/^(tools\/deploy\/|\.github\/workflows\/deploy|(apps|sheet)-[a-z]+\/.*\.gs$|tools\/test\/(cases\/|(mock|case_run)\.js))/, 'node tools/deploy/gas_test.js', '배포 도구 시험(gas_test, 진짜 서버 코드를 고쳐 보며 시험)'],
    [/^tools\/(queue\/|test\/queue_test)/, 'node tools/test/queue_test.js', '큐 시험(queue_test)'],
    [/^\.claude\/hooks\/(precheck|notecheck)|hook_test/, 'node tools/test/hook_test.js', '훅 시험(hook_test)'],
    [/^\.claude\/hooks\/(filecheck|names|shape)|filecheck_test/, 'node tools/test/filecheck_test.js', '파일 점검 시험(filecheck_test)'],
    [/^tools\/(dev\/common_sync|test\/sync_test)\.py$/, 'python3 tools/test/sync_test.py', '공통 맞추기 도구 시험(sync_test)'],
  ],
  'flight-tracker': [
    [/^(apps-(flight|common)\/|tools\/(pages|test)\/)/, 'node tools/test/flight_page.js', '항공권 화면 시험(flight_page)', PW],
    [/^tools\/(pages\/|test\/(flight_shot|page)\.js)/, 'node tools/test/flight_shot.js', '항공권 화면 폭마다 글자 넘침(flight_shot)', PW],
    MAKE,
    [GS, 'node tools/test/gs_check.js && node tools/test/flight_test.js', '항공권 서버 시험(gs_check·flight_test)'],
    [GS, 'node tools/test/same_result.js - flight', '항공권 서버가 저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
    [/^tools\/(queue\/|test\/queue_test)/, 'node tools/test/queue_test.js', '큐 시험(queue_test)'],
  ],
  'stock-score': [
    [/^([^/]+\.(html|css|js)$|tools\/(pages\/|dev\/pages|test\/page))/, 'node tools/dev/pages.js', '세 페이지 화면 점검(pages.js)', PW],
    [/^((index|journal)\.html$|tools\/pages\/|tools\/test\/(page|page_fail)\.js)/, 'node tools/test/page_fail.js', '서버·자료가 안 될 때의 화면(page_fail)', PW],
    [/^(apps-script\/signal\.gs|journal\.html|tools\/(pages\/local\.js|test\/timing_test\.js|learn\/(timing|7_backtest|8_bars)\.js))$/, 'node tools/test/timing_test.js --sim', '매매 시점: 백테스트 장부 = 매매일지, 서버 매매일 = 화면(timing_test, 50초)', PW],
    [/^(backtest\.html|tools\/check_page\.js)$/, 'node tools/check_page.js', '시험 카드 점검(check_page)'],
    [/^(apps-script\/.*\.gs|tools\/pages\/local\.js|tools\/test\/score_same\.js|tools\/learn\/3_build\.js)$/, 'node tools/test/score_same.js', '서버 점수 = 화면 점수 = 학습 점수(score_same)'],
    [GS, 'node tools/test/gs_check.js && node tools/test/same_result.js - stock', '서버 이름 겹침·저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
  ],
  'galaxy-ko': [
    [/^(docs\/(index\.html|version\.txt)$|tools\/pages\/)/, 'python3 -B tools/pages/page_ver.py --check docs/index.html', '공통 화면 코드·판 번호(page_ver --check)'],
    [/^[^/]+\.(py|json)$|^tools\/(crawl_test|mock_crawl)/, 'python3 -B tools/crawl_test.py', '순위 받기 시험(crawl_test, 출처는 가짜)'],
    [/^[^/]+\.(py|json)$|^tools\/(crawl_test|mock_crawl|make_feed)/, 'python3 -B tools/mock_crawl.py', '지금 자료로 모의 실행(mock_crawl)'],
    [/^(docs\/|tools\/(pages\/|screen_test|test\/))/, 'node tools/screen_test.js', '순위 컷 화면(screen_test)', PW],
    [/^(docs\/|tools\/(pages\/|page_fail|test\/))/, 'node tools/page_fail.js', '자료가 안 될 때의 화면·편집 모드(page_fail)', PW],
  ],
  'seilsci.github.io': [
    [/^(index\.html|data\.json|tools\/(pages\/|screen_check|test\/))/, 'node tools/screen_check.js', '첫 화면 오류 점검(screen_check)', PW],
    [/^(index\.html$|tools\/(pages\/|page_fail|test\/))/, 'node tools/page_fail.js', '자료가 안 될 때의 첫 화면(page_fail)', PW],
    [/^tools\/commit_stats/, 'python3 tools/commit_stats_test.py', '커밋 세기 시험(commit_stats_test)'],
  ],
  'decoder-helper': [
    [/^(index\.html$|tools\/pages\/)/, 'python3 -B tools/pages/page_ver.py --check index.html', '공통 화면 코드(page_ver --check)'],
    [GS, 'node tools/test/gs_check.js && node tools/test/same_result.js - decoder', '기록 서버 이름 겹침·저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
    [/^tools\/table\/fetch/, 'node tools/table/fetch_test.js', '기록 받기 시험(fetch_test)'],
    [/^(js\/(rollout|algorithm|prior)|tools\/table\/(app|eng|eng_same))\.js$/, 'node tools/table/eng_same.js', '추천 계산기 = 기준 계산기(eng_same)'],
    [/^(js\/(tables|algorithm|prior)|tools\/table\/(app|chktab))\.js$/, 'node tools/table/chktab.js', '시작 표를 화면이 제대로 읽는지(chktab)'],
    [/^(index\.html|style\.css|js\/|tools\/(pages\/|page\/|test\/page))/, 'node tools/page/page_fail.js', '기록 서버·파일이 안 될 때의 화면(page_fail)', PW],
    [/^(index\.html|style\.css|js\/|tools\/(table\/verify\/(ui_plain|simx)|test\/page|page\/play)\.js)/, 'node tools/table/verify/ui_plain.js 25', '일반 화면 25판(matchSim 25/25)', PW],
  ],
  'seilsci-homepage': [
    [/^(?!notes\/|\.github\/|\.claude\/)[^]*\.(html?|css|js)$/, 'node notes/tools/screen_check.js --changed', '화면 점검(screen_check, 오류 0)', PW],
    [/^(?!notes\/|\.github\/|\.claude\/)[^]*\.(html?|css|js|json|xml|php)$|link_check/, 'python3 notes/tools/link_check.py', '사이트 안 링크·검색 목록·sitemap(link_check)'],
    [/^(?!notes\/)[^]*\.html?$|pdf_links/, 'python3 notes/tools/pdf_links.py', 'PDF 단추가 모두 열리는지(pdf_links, 없음 0)'],
    [/\.php$|php_test/, 'python3 notes/tools/php_test.py', '게시판 중계·견적 접수 시험(php_test, 메일·게시판은 가짜)', 'php'],
    [/^(search\.(js|json)|pdfview\.html|(index|Data|sonics|VilberLourmat)\.htm|m\/(index|sonics)\.html|m\/c\/data\.html)$|^\.github\/stamp_versions|(page_fail|\/page)\.js$/, 'node notes/tools/page_fail.js', '검색·게시판·PDF·판 번호(page_fail)', PW],
  ],
  'seil-bizautomation-vba': [
    [/\.bas$|^tools\/vba_tool/, 'python3 -B tools/vba_tool.py check | grep -v "^✓"; a=${PIPESTATUS[0]}; python3 -B tools/vba_tool.py lint | grep -v "^✓"; [ "$a${PIPESTATUS[0]}" = 00 ]', '.bas CP949·CRLF·컴파일 오류(vba_tool)'],
    [/^tools\/vba_tool/, 'python3 tools/vba_tool_test.py', '.bas 점검 도구 시험(vba_tool_test)'],
    [/^(py\/.*\.py|modules\/modVoucherCost\.bas|tools\/py_test\.py)$/, 'python3 tools/py_test.py', 'PC 스크립트 시험(py_test)', 'numpy PIL:pillow openpyxl'],
  ],
  'galaxy25-update': [
    [/\.(py|json)$|^\.github\/workflows\/watch/, 'python3 tools/check_test.py', '새 빌드 알림 시험(check_test, 실제로는 안 보냄)'],
  ],
  'seil-ledger-appscript': [
    [/^[^/]+\.gs$|^tools\/test\//, 'node tools/test/gs_check.js && node tools/test/same_result.js - ledger', '이름 겹침·저장해 둔 결과와 같은지(뜻한 변경이면 --save)'],
  ],
};

const sh = (c, cwd) => execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1e9 }).trim();
const tried = (f, d) => { try { return f(); } catch (e) { return d; } };
const lines = s => s.split('\n').filter(Boolean);

// ① 저장소: 이름은 GitHub 주소(origin)의 끝 이름, 없으면 폴더 이름 — 소문자로(클라우드 Galaxy25-update·PC E:\02_회사홈페이지처럼 폴더 이름이 달라도 찾게)
function repoOf(dir) {
  const root = sh('git rev-parse --show-toplevel', dir), url = tried(() => sh('git remote get-url origin', root), '');
  const cand = [(process.env.GITHUB_REPOSITORY || '').split('/').pop(), url.replace(/\.git$/, '').split(/[\/:]/).pop(), path.basename(root)].map(s => s.toLowerCase());
  const name = cand.find(n => RULES[n]) || cand.find(Boolean); return { root, name, rules: RULES[name] };
}
// 명령에서 push를 찾음: 글 속의 말(파일에 써넣는 글·따옴표 안·주석)은 빼고. dir = 어느 폴더에서(앞의 'cd 경로'나 'git -C 경로', 없으면 지금 폴더), main = main에 올리는지
function pushOf(cmd, cwd) {
  const bare = cmd.replace(/<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[^]*?\n\s*\2(?=\n|$)/g, '$3').replace(/(^|\s)#[^\n]*/g, '$1');
  const code = bare.replace(/(-c\s+)?("(?:[^"\\]|\\.)*"|'[^']*')/g, (q, c) => c || !/[\s;&|()]/.test(q) ? q : q.replace(/\b(git|ship|cd)\b/g, '_'));   // 빈칸이 있는 따옴표 글 속의 push는 말일 뿐(bash -c "…"만 명령)
  const m = /\bgit\s+(?:-C\s+(\S+)\s+)?push\b([^;&|\n]*)|(?:^|[;&|(\n]|\b(?:bash|sh|do|then|else|time)\s)\s*(?:\w+=\S*\s+|-\w+\s+)*(?:[^\s;&|()]*\/)?ship\.sh\b/.exec(code); if (!m) return null;
  const cds = [...code.slice(0, m.index).matchAll(/(?:^|[;&|(\n"']|\bdo|\bthen)\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|)]+)/g)], d = (m[1] || (cds.length ? cds[cds.length - 1][1] : '')).replace(/^(["'])(.*)\1$/, '$2').replace(/^~(?=\/|$)/, process.env.HOME || '~');
  return { dir: d.includes('$') ? null : path.resolve(cwd, d), main: !m[2] && /ship\.sh/.test(m[0]) || /[\s:]main\b/.test(m[2] || ''), dry: /--dry-run|\s-n\b/.test(m[2] || '') };
}
// 이 변경에 걸리는 점검 [, 명령, 이름, 필요한 것, 명령에 넣어 줄 글]. files가 null이면 전부. 바뀐 파일 하나하나는 어느 저장소나 봄(base = 줄 끝을 견줄 커밋)
function pick(rules, files, base) {
  return [[null, 'node .claude/hooks/filecheck.js --base=' + base + (files ? ' -' : ''), '파일마다 문법·이름·줄 끝(filecheck)', '', (files || []).join('\n')], ...rules.filter(([re]) => !files || files.some(f => re.test(f)))];
}
// 명령 하나를 돌려 {ok, out, sec}. 시간을 넘기면 그 명령이 띄운 것까지 멈춤
function run([, c, , , inp = ''], cwd, ms, env = {}) {
  c = c.replace('.claude/hooks/filecheck.js', JSON.stringify(path.join(__dirname, 'filecheck.js').replace(/\\/g, '/')));   // 올리는 저장소 것이 아니라 이 훅 옆의 것(같은 판)
  return new Promise(z => {
    const t0 = Date.now(), p = spawn('bash', ['-c', c], { cwd, detached: true, env: Object.assign({}, process.env, env) }); let out = '';
    p.stdin.on('error', () => { }); p.stdin.end(inp); p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
    const t = setTimeout(() => { out += '\n시간 초과(' + ms / 1000 + '초)'; try { process.kill(-p.pid, 'SIGKILL'); } catch (e) { } }, ms);
    p.on('close', s => { clearTimeout(t); z({ ok: s === 0, out: out.trim(), sec: ((Date.now() - t0) / 1000).toFixed(1) }); });
  });
}
// 여럿 돌리기: 화면 시험은 하나씩(저마다 창을 여럿 열어, 겹치면 느려져 멀쩡한 것이 틀렸다고 나옴 — 2026-12-23 14가지를 한꺼번에 돌리다 겪음), 그 옆에서 나머지를 둘씩
const together = (jobs, go) => {
  const web = r => (r[3] || '').split(' ').includes(PW), lane = L => (async () => { const a = []; for (let r; r = L.shift();) a.push(await go(r)); return a; })(), W = jobs.filter(web), E = jobs.filter(r => !web(r));
  return Promise.all([lane(W), lane(E), lane(E)]).then(a => a.flat());
};
// 이 컴퓨터에 없는 것들
function missing([, c, , need = '']) {
  const has = (p, a) => !spawnSync(p, a, { stdio: 'ignore' }).error, out = (c.match(/\b(python3|node)\b/g) || []).filter((p, i, a) => a.indexOf(p) === i && !has(p, ['--version']));
  need.split(' ').filter(Boolean).forEach(n => {
    const m = n.split(':')[0]; if (n === 'php' ? !has('php', ['-v']) : n === PW ? spawnSync('node', ['-e', "require('playwright')"], { stdio: 'ignore' }).status : spawnSync('python3', ['-c', 'import ' + m], { stdio: 'ignore' }).status) out.push(n.split(':').pop());
  });
  return out;
}
// 보여 줄 줄: ✖가 있으면 그 줄들과 끝 줄, 없으면 첫 오류 줄들과 끝 결과
const pickLines = L => { const x = L.filter(l => /^\s*(✖|FAIL|틀림)/.test(l)); return L.length <= 14 ? L : x.length ? x.slice(0, 12).concat(L.slice(-1)) : L.slice(0, 4).concat(['…'], L.slice(-9)); };
const git = (root, a) => lines(sh('git -c core.quotePath=false ' + a, root));   // 한글 파일 이름 그대로
const loose = root => git(root, 'ls-files --others --exclude-standard');   // 아직 git에 안 넣은 파일
// 견줄 커밋(from)과 다른 파일 + 아직 커밋 안 한 파일
function changed(root, from) { return [...new Set([...git(root, 'diff --name-only ' + (from === 'origin/main' ? from + '...HEAD' : from + ' HEAD')), ...git(root, 'diff --name-only HEAD'), ...loose(root)])]; }

// PR 점검(--ci)과 전부 보기(--all). 필요한 것이 없으면 건너뛰지 않고 실패(그 시험이 실패로 끝남). --need = 깔 것만 알려 줌(워크플로가 먼저 부름)
function ci(all) {
  const { root, name, rules } = repoOf(process.cwd());
  if (!rules) { console.log('[점검] ✖ ' + name + ': RULES에 이 저장소가 없어요(이름이 바뀌었으면 RULES도) → 아무것도 안 보고 통과하지 않게 실패'); process.exit(1); }
  const files = all ? null : tried(() => git(root, 'diff --name-only HEAD^1 HEAD'), null);   // 받은 기록이 얕아 못 견주면 전부
  const from = files ? 'HEAD^1' : tried(() => sh('git merge-base origin/main HEAD', root), 'HEAD'), hit = pick(rules, files, from);   // 전부 볼 땐 main에서 갈라진 곳과 견줌 — HEAD와 견주면 이미 커밋한 새 코드가 구조를 어겨도 못 봄(2026-12-27)
  const need = [...new Set(hit.flatMap(r => (r[3] || '').split(' ')).filter(Boolean))];
  if (process.argv.includes('--need')) { console.log('browser=' + (need.includes(PW) ? 1 : 0) + '\npip=' + need.filter(n => n !== PW && n !== 'php').map(n => n.split(':').pop()).join(' ')); return; }
  console.log('[점검] ' + name + ': ' + (files ? '바뀐 파일 ' + files.length + '개' : '전부') + ' → 점검 ' + hit.length + '/' + (rules.length + 1) + '가지');
  together(hit, r => run(files ? r : [r[0], r[1].replace(' --changed', ''), ...r.slice(2)], root, 900000, files ? { CHECK_BASE: 'HEAD^1' } : {}).then(z => {   // CHECK_BASE = 홈페이지 screen_check --changed가 견줄 곳
    console.log('\n[점검] ' + r[2] + '\n$ ' + r[1] + '\n' + z.out + '\n' + (z.ok ? '✔ ' : '✖ 실패 ') + r[2] + ' (' + z.sec + '초)'); return z.ok;
  })).then(a => { console.log('\n' + (a.every(Boolean) ? '모두 통과' : '✖ 실패 ' + a.filter(x => !x).length + '가지')); process.exit(a.every(Boolean) ? 0 : 1); });
}
// 이 저장소의 점검 목록을 보여 줌(● = 지금 바뀐 파일에 걸려 돌 것)
function list() {
  const { root, name, rules } = repoOf(process.cwd()), files = changed(root, 'origin/main'), hit = pick(rules || [], files, 'HEAD');
  console.log(name + ': main과 다른 파일 ' + files.length + '개'); pick(rules || [], null, 'HEAD').forEach((r, i) => console.log((!i || hit.includes(r) ? '● ' : '○ ') + r[2] + (missing(r).length ? ' (없음: ' + missing(r).join('·') + ')' : '') + '\n    ' + r[1].slice(0, 160)));
}

function hook() {
  const inp = tried(() => JSON.parse(fs.readFileSync(0, 'utf8') || '{}'), {}), cmd = String((inp.tool_input || {}).command || ''), push = pushOf(cmd, inp.cwd || process.cwd());
  if (!push || push.dry) process.exit(0);
  const stop = m => { console.error('[올리기 전 점검] ' + m); process.exit(2); };
  if (!push.dir) stop('어느 저장소인지 알 수 없는 push(반복문·변수 경로)라 점검을 못 해 막았어요. 저장소마다 `cd 경로 && git push …`로 따로 올리세요.');
  const R = tried(() => repoOf(push.dir), null); if (!R || !R.rules) process.exit(0);
  const { root, name, rules } = R, all = tried(() => changed(root, 'origin/main'), null); if (!all) process.exit(0);
  // 이번에 바뀐 것 가운데: 원본(옆 household-ledger)과 다른 공통 파일 복사본, 지운 파일을 가리키는 문서, 색인에 없는 notes, 너무 긴 CLAUDE.md(옆에 household-ledger가 없으면 못 봄)
  const sync = path.join(root, '..', 'household-ledger', 'tools', 'dev', 'common_sync.py');
  if (fs.existsSync(sync)) {
    const z = spawnSync('python3', [sync, '--hook', name], { encoding: 'utf8' }), bad = lines(z.stdout || '').filter(l => l.split(' ').some(w => all.includes(w)));
    if (z.status !== 0) console.error('[올리기 전 점검] common_sync.py --hook이 안 돌아 공통 파일·문서는 못 봄: ' + ((z.stderr || '').trim().split('\n')[0] || z.error || '종료 ' + z.status));
    if (bad.length) stop('공통 파일이나 문서가 안 맞아요.\n' + bad.join('\n')
      + '\n· 복사본·그쪽에서 고침 → 원본(household-ledger)에서 고치고 `python3 tools/dev/common_sync.py --apply`(원본이 옛것이면 먼저 git pull)\n· 없는 경로·색인·너무 김 → 그 문서를 고침(지운 파일을 일부러 적은 줄이면 그 줄에 "지움"이라고 적기)');
  }
  // 지난번 통과 기록 {rules, main, branch: 통과한 변경, head: 통과한 커밋}
  const okf = path.resolve(root, sh('git rev-parse --git-dir', root), 'precheck_ok'), old = tried(() => JSON.parse(fs.readFileSync(okf, 'utf8')), {});
  const rh = crypto.createHash('md5').update(rules.map(String).join('\n') + ['filecheck.js', 'names.js', 'shape.js', 'filecheck.py'].map(f => tried(() => fs.readFileSync(path.join(__dirname, f), 'utf8'), '')).join('')).digest('hex').slice(0, 8), ok = old.rules === rh ? old : { rules: rh };
  const head = sh('git rev-parse HEAD', root), key = head + ':' + sh('git diff HEAD | git hash-object --stdin', root), toMain = push.main || tried(() => sh('git rev-parse --abbrev-ref HEAD', root), '') === 'main';
  if (ok.main === key || (!toMain && ok.branch === key)) process.exit(0);
  const part = !toMain && ok.head && tried(() => sh('git cat-file -t ' + ok.head, root), '') === 'commit', files = part ? changed(root, ok.head) : all, base = tried(() => sh('git merge-base origin/main HEAD', root), 'HEAD');
  const not = new Set(loose(root)), jobs = pick(rules, files, base); jobs[0][4] = files.filter(f => !not.has(f)).join('\n');   // git에 안 넣은 파일은 올라가지 않으니 하나하나 볼 때는 뺌
  together(jobs, async r => {
    const miss = missing(r); if (miss.length) { console.error('[올리기 전 점검] ' + r[2] + ': ' + miss.join('·') + ' 없음 → 건너뜀(직접 돌려 확인)'); return true; }
    const z = await run(r, root, Math.max(1000, 280000 - performance.now())); if (z.ok) return true;   // 모두 합쳐 280초(설정의 300초를 넘기면 훅이 말없이 꺼져 그대로 올라감)
    const L = z.out.split('\n'), tail = pickLines(L).join('\n');
    console.error('[올리기 전 점검] ' + r[2] + ' 실패(' + z.sec + '초) → push를 막았어요. 고친 뒤 다시 올리세요.\n명령: ' + r[1] + '\n' + tail); return false;
  }).then(a => {
    if (!a.every(Boolean)) process.exit(2);
    ok.branch = key; if (!part) ok.main = key; if (!sh('git status --porcelain --untracked-files=no', root)) ok.head = head;
    tried(() => fs.writeFileSync(okf, JSON.stringify(ok))); process.exit(0);
  });
}

if (require.main !== module) module.exports = { RULES, pushOf, together };   // 시험(household-ledger tools/test/hook_test.js)이 불러 씀
else if (process.argv.includes('--list')) list(); else if (process.argv.includes('--all')) ci(true); else if (process.argv.includes('--ci')) ci(); else hook();
