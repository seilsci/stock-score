#!/usr/bin/env node
// 올리기 전 점검 훅(Claude Code PreToolUse·Bash). 9곳 공통 파일 — household-ledger에서 고치고 `python3 tools/dev/common_sync.py --apply`로 나머지 8곳 .claude/hooks/에 복사.
// household-ledger 점검은 임시 폴더에 만들어 봄(옆 seilsci.github.io가 없어도 되고 그 저장소 파일을 안 바꿈), 디코더는 /dev/stderr 대신 awk(훅 안엔 /dev/stderr 없음), 2026-12-18.
// 2026-12-18 사용자 "화면 점검 훅도 전부 넣어줘": 화면이 없는 저장소는 그 저장소의 문법·lint 점검을 돌림(RULES 아래 5곳).
// 언제: 2026-12-17 사용자 "화면 고치면 자동으로 점검 도는 훅도 만들어줘". Claude가 git push·ship.sh를 실행하려 할 때만 돎.
// 하는 일: 올릴 변경(origin/main 이후 커밋 + 아직 커밋 안 한 것)에 화면 파일이 있으면 그 저장소의 점검을 돌리고, 실패하면 push를 막음(종료 코드 2 → Claude가 오류를 보고 고침).
//          같은 변경이 이미 통과했으면 다시 안 돌림(git 폴더의 precheck_ok). 점검에 필요한 프로그램(python3 등)이 없으면 경고만 하고 막지 않음.
// 시험: echo '{"tool_input":{"command":"git push origin HEAD:main"},"cwd":"'$PWD'"}' | node .claude/hooks/precheck.js; echo $?   (0 = 통과·해당 없음, 2 = 막음)
// 통과 기준: 화면 파일을 안 바꿨으면 아무것도 안 함, 바꿨으면 저장소 점검의 통과 기준(아래 RULES)과 같음.
// 2026-12-20: household-ledger는 공통 화면 코드(tools/pages/common.js·common-end.html)와 build.py를 바꿔도 점검(사용자 "둘 다 해줘" — 공통 파일 분리 뒤 SAVE 오류가 점검 없이 올라간 일).
const { execSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');

// 저장소(폴더 이름) → [바뀐 파일 정규식, 점검 명령(bash), 이름]
const RULES = {
  'seilsci-homepage': [[/^(?!notes\/|\.github\/|\.claude\/)[^]*\.(html?|css|js)$/, 'node notes/tools/screen_check.js --changed', '화면 점검(screen_check, 오류 0)']],
  'household-ledger': [
    [/^(apps-script\/Index\.html|tools\/pages\/(todo|index|common-end)\.html|tools\/pages\/(common\.js|build\.py))$/, 'T=$(mktemp -d) && mkdir -p $T/household $T/todo && python3 tools/pages/build.py $T/household/index.html >/dev/null && python3 tools/pages/build.py --todo $T/todo/index.html >/dev/null && { [ -f tools/test/data/export_all.json ] || [ -f tools/test/data/sample.json ] || node tools/test/make_sample.js >/dev/null; } && STOCK_DIR=$T node tools/test/smoke.js; r=$?; rm -rf $T; exit $r', '실제 화면 파일로 smoke(화면 오류 0)'],
  ],
  'flight-tracker': [[/^(apps-flight\/|tools\/pages\/flight\.html$)/, 'T=$(mktemp -d) && { [ -f tools/test/data/sample.json ] || node tools/test/make_sample.js >/dev/null; } && node tools/test/flight_test.js && python3 tools/pages/build.py $T/flight/index.html >/dev/null && STOCK_DIR=$T node tools/test/flight_page.js; r=$?; rm -rf $T; exit $r', '항공권 서버·화면 시험(2026-12-18 household-ledger에서 옮김)']],
  'stock-score': [
    [/^[^/]+\.(html|css|js)$/, 'node tools/dev/pages.js', '세 페이지 화면 점검(pages.js)'],
    [/^backtest\.html$/, 'node tools/check_page.js', '시험 카드 점검(check_page)'],
  ],
  'galaxy-ko': [[/^(?!notes\/|\.claude\/|\.github\/)[^]+$/, 'set -o pipefail; h="$(md5sum docs/index.html docs/version.txt)"; bash tools/check.sh 2>&1 | tail -6 && { [ "$h" = "$(md5sum docs/index.html docs/version.txt)" ] || { echo "판 번호가 바뀜(stamp_version) → 커밋하고 다시 올리세요"; exit 1; }; }', 'tools/check.sh(문법·crawl 모의·화면·편집 시험)']],
  'seilsci.github.io': [[/^(index\.html|data\.json|tools\/)/, 'node tools/screen_check.js', '첫 화면 오류 점검(screen_check)']],
  'seil-ledger-appscript': [[/\.gs$/, 't=$(mktemp --suffix=.js); cat *.gs > "$t" && node --check "$t"; r=$?; rm -f "$t"; exit $r', '.gs 문법(합쳐서 node --check)']],
  'seil-bizautomation-vba': [
    [/\.bas$/, 'for f in modules/*.bas al/*.bas; do python3 -B tools/vba_tool.py check "$f" >/dev/null && python3 -B tools/vba_tool.py lint "$f" >/dev/null || { echo "✗ $f"; python3 -B tools/vba_tool.py check "$f"; python3 -B tools/vba_tool.py lint "$f"; exit 1; }; done', '.bas CP949·CRLF·Dim 중복(vba_tool)'],
    [/\.py$/, 'PYTHONPYCACHEPREFIX=/tmp/pyc python3 -m py_compile py/*.py tools/*.py', '파이썬 문법'],
  ],
  'galaxy25-update': [[/\.py$/, 'PYTHONPYCACHEPREFIX=/tmp/pyc python3 -m py_compile *.py', '파이썬 문법']],
  'decoder-helper': [[/^(index\.html|style\.css|js\/)/, "mkdir -p tools/table/verify/out && node tools/table/verify/simx.js C 0 25 > tools/table/verify/out/tNC.0.json && node tools/table/verify/simx.js C 25 5 > tools/table/verify/out/tNC.1.json && SIMF=tNC node tools/table/verify/ui_plain.js 25 | tail -1 | awk '{print} /\"matchSim\":25,.*\"errs\":\\[\\]/{ok=1} END{exit !ok}'", '일반 화면 25판(matchSim 25/25·errs [])']],
};

// PR 점검(GitHub Actions, 2026-12-20 사용자 "걸어줘", "전체가 다 필요한데"): `node .claude/hooks/precheck.js --ci` = 이 저장소의 점검을 바뀐 파일과 상관없이 모두 돌림.
// 필요한 프로그램이 없으면 건너뛰지 않고 실패. 홈페이지 screen_check는 전체(--changed 뺌). .github/workflows/precheck.yml(10곳 같은 파일)이 PR마다 부름.
if (process.argv.includes('--ci')) {
  const sh0 = c => execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const root0 = sh0('git rev-parse --show-toplevel'), name0 = (process.env.GITHUB_REPOSITORY || '').split('/').pop() || path.basename(root0);
  const rules0 = RULES[name0.toLowerCase()];
  if (!rules0) { console.log('[PR 점검] ' + name0 + ': 점검이 없어요'); process.exit(0); }
  let bad = 0;
  for (const [, c0, nm] of rules0) {
    const c = c0.replace(' --changed', '');
    console.log('[PR 점검] ' + nm + '\n$ ' + c);
    const r = spawnSync('bash', ['-c', c], { cwd: root0, encoding: 'utf8', stdio: 'inherit', timeout: 900000 });
    if (r.status !== 0) { console.log('✖ ' + nm + ' 실패(종료 ' + r.status + ')'); bad++; } else console.log('✔ ' + nm);
  }
  process.exit(bad ? 1 : 0);
}
let inp = {}; try { inp = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { process.exit(0); }
const cmd = String((inp.tool_input || {}).command || '');
if (!/\bgit\s+push\b|ship\.sh\b/.test(cmd)) process.exit(0);

// 어느 저장소에서 올리나: 명령 앞 'cd 경로', 'git -C 경로', 없으면 지금 폴더
let dir = inp.cwd || process.cwd();
const m = cmd.match(/(?:^|[;&|]\s*)cd\s+("([^"]+)"|'([^']+)'|([^\s;&|]+))/) || cmd.match(/git\s+-C\s+("([^"]+)"|'([^']+)'|([^\s;&|]+))/);
if (m) { const d = (m[2] || m[3] || m[4]).replace(/^~(?=\/|$)/, process.env.HOME || '~'); dir = path.resolve(dir, d); }
const sh = (c, cwd) => execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
let root; try { root = sh('git rev-parse --show-toplevel', dir); } catch (e) { process.exit(0); }
// 저장소 이름: GitHub 주소(origin)의 끝 이름, 없으면 폴더 이름 — 둘 다 소문자로(클라우드 Galaxy25-update·PC E:\02_회사홈페이지처럼 폴더 이름이 달라도 찾게, 2026-12-18)
let rname = ''; try { rname = sh('git remote get-url origin', root).replace(/\.git$/, '').split(/[\/:]/).pop(); } catch (e) {}
const rules = RULES[(rname || path.basename(root)).toLowerCase()] || RULES[path.basename(root).toLowerCase()]; if (!rules) process.exit(0);

let files = [];
try { files = sh('git diff --name-only origin/main...HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard', root).split('\n').filter(Boolean); } catch (e) { process.exit(0); }
const hit = rules.filter(([re]) => files.some(f => re.test(f)));
if (!hit.length) process.exit(0);

// 같은 변경이면 한 번만(브랜치 push·main push를 따로 해도 점검은 한 번)
let key = ''; try { key = sh('git rev-parse HEAD', root) + ':' + sh('git diff HEAD | git hash-object --stdin', root); } catch (e) {}
let okf = ''; try { okf = path.resolve(root, sh('git rev-parse --git-dir', root), 'precheck_ok'); } catch (e) {}
if (key && okf && fs.existsSync(okf) && fs.readFileSync(okf, 'utf8') === key) process.exit(0);

for (const [, c, name] of hit) {
  const need = (c.match(/\b(python3|node)\b/g) || []).filter((p, i, a) => a.indexOf(p) === i);
  const miss = need.filter(p => spawnSync(p, ['--version']).error);
  if (miss.length) { console.error(`[올리기 전 점검] ${name}: ${miss.join('·')} 없음 → 건너뜀(직접 돌려 확인)`); continue; }
  const r = spawnSync('bash', ['-c', c], { cwd: root, encoding: 'utf8', timeout: 280000 });
  if (r.status !== 0) {
    const L = ((r.stdout || '') + (r.stderr || '')).trim().split('\n'), tail = (L.length > 14 ? L.slice(0, 4).concat(['…'], L.slice(-9)) : L).join('\n');   // 첫 오류 줄 + 끝 결과
    console.error(`[올리기 전 점검] ${name} 실패 → push를 막았어요. 고친 뒤 다시 올리세요.\n명령: ${c}\n${tail}`);
    process.exit(2);
  }
}
if (key && okf) try { fs.writeFileSync(okf, key); } catch (e) {}
process.exit(0);
