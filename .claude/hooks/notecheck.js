#!/usr/bin/env node
// 작업 끝 기록 확인 훅(Claude Code Stop). 4곳 공통 파일 — household-ledger에서 고치고 같은 파일을 seilsci-homepage·stock-score·decoder-helper .claude/hooks/에 복사.
// 언제: 2026-12-17 사용자 "작업 끝날 때 기록 빠졌는지 확인하는 훅 만들어줘". Claude가 답을 끝내려 할 때마다 돎.
// 하는 일: Claude가 올린 커밋(본문에 Co-Authored-By: Claude) 중 지난 확인 이후 것을 모아, 코드·화면 파일은 바뀌었는데
//          기록 파일(notes/·CLAUDE.md·docs/NOTES.md 등)이 하나도 안 바뀌었으면 끝내기를 막음(종료 코드 2 → Claude가 기록을 적고 올림).
//          통과하면 .git/notecheck_ok에 그때 HEAD를 적어 다음엔 그 뒤 커밋만 봄(처음엔 오늘(KST) 커밋부터).
//          기록이 필요 없는 변경(오타 등)이면 Claude가 이유를 답에 쓰고 `touch .git/notecheck_skip` → 한 번 통과.
//          커밋 안 한 변경은 안 봄(물어보려고 멈춘 중간 작업을 막지 않게). 막은 뒤 같은 턴에 다시 막지 않음(stop_hook_active).
// 시험: echo '{"cwd":"'$PWD'"}' | node .claude/hooks/notecheck.js; echo $?   (0 = 통과·해당 없음, 2 = 막음)
// 통과 기준: 범위 안 Claude 커밋에 기록 파일 변경이 1개 이상, 또는 기록 대상 파일 변경이 0개.
// 커밋 기록 페이지(사이트 저장소 commits/, 사이트 = seilsci.github.io, 옮기기 전엔 stock-score): 통과했고 새 Claude 커밋이 있었으면 commit_stats.py로 data.json을 새로 세어
//   그 파일 하나만 사이트 저장소 main에 올림(임시 index로 origin/main 위에 커밋 → 작업 브랜치·안 올린 작업은 건드리지 않음). 실패해도 막지 않음.
const { execSync } = require('child_process');
const fs = require('fs'), path = require('path');

const REC = /^(notes\/|CLAUDE\.md$|docs\/(NOTES|LESSONS[^/]*|EXP-ORDER|DESIGN)\.md$|\.claude\/skills\/)/; // 기록으로 치는 파일
const SKIP = /^(queue\/|result\/|data\/|commits\/data\.json$|(household|todo|flight)\/|\.github\/workflows\/.*\.lock$)|(^|\/)(package-lock\.json|sitemap\.xml)$/; // 기록 없어도 되는 파일(자동·자료, household/·todo/·flight/ = 가계부 build.py 결과라 기록은 household-ledger에)

let inp = {}; try { inp = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { process.exit(0); }
if (inp.stop_hook_active) process.exit(0);

const sh = (c, cwd) => { try { return execSync(c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { return null; } };
const top = d => sh('git rev-parse --show-toplevel', d);

// 볼 저장소: 지금 폴더의 저장소 + 같은 상위 폴더에 있는, 이 훅을 가진 저장소(클라우드는 여러 저장소를 나란히 둠)
const base = process.env.CLAUDE_PROJECT_DIR || inp.cwd || process.cwd();
const repos = new Set();
const t0 = top(base); if (t0) repos.add(t0);
const parent = t0 ? path.dirname(t0) : base;
try { for (const n of fs.readdirSync(parent)) { const d = path.join(parent, n); if (fs.existsSync(path.join(d, '.git')) && fs.existsSync(path.join(d, '.claude/hooks/notecheck.js'))) repos.add(d); } } catch (e) {}

const today = sh("TZ=Asia/Seoul date '+%Y-%m-%d 00:00:00 +0900'", base) || '';
const bad = []; let fresh = false;
for (const r of repos) {
  const gd = sh('git rev-parse --git-dir', r); if (!gd) continue;
  const gdir = path.resolve(r, gd), okF = path.join(gdir, 'notecheck_ok'), skF = path.join(gdir, 'notecheck_skip');
  const head = sh('git rev-parse HEAD', r); if (!head) continue;
  let mark = ''; try { mark = fs.readFileSync(okF, 'utf8').trim(); } catch (e) {}
  if (mark && sh(`git merge-base --is-ancestor ${mark} HEAD && echo y`, r) !== 'y') mark = '';
  const range = mark ? `${mark}..HEAD` : `--since="${today}" HEAD`;
  const shas = (sh(`git log ${range} --no-merges --format='%H%x09%an%x09%(trailers:key=Co-Authored-By,valueonly,separator=;)'`, r) || '')
    .split('\n').filter(l => l && /claude/i.test(l.split('\t').slice(1).join(' '))).map(l => l.split('\t')[0]);
  const ok = () => { try { fs.writeFileSync(okF, head + '\n'); } catch (e) {} };
  if (fs.existsSync(skF)) { try { fs.unlinkSync(skF); } catch (e) {} ok(); continue; }
  if (!shas.length) { ok(); continue; }
  fresh = true;
  const files = new Set();
  for (const s of shas) for (const f of (sh(`git -c core.quotePath=false diff-tree --no-commit-id --name-only -r ${s}`, r) || '').split('\n')) if (f) files.add(f);
  const all = [...files], rec = all.filter(f => REC.test(f)), work = all.filter(f => !REC.test(f) && !SKIP.test(f));
  if (rec.length || !work.length) { ok(); continue; }
  bad.push(`- ${path.basename(r)}: Claude 커밋 ${shas.length}개, 바뀐 파일 ${work.length}개(${work.slice(0, 4).join(', ')}${work.length > 4 ? ' …' : ''})인데 notes·CLAUDE.md 기록 없음`);
}
if (!bad.length) { if (fresh) stats(); process.exit(0); }
process.stderr.write('[기록 확인 훅] 올린 작업에 기록이 빠졌어요.\n' + bad.join('\n') +
  '\n→ 색인이 가리키는 notes 맨 아래에 `- 날짜(KST): 무엇(사용자 "말")` 한 줄(규칙이면 CLAUDE.md)을 적어 올리세요.' +
  '\n→ 기록할 필요가 없는 변경이면 이유를 답에 쓰고 그 저장소에서 `touch .git/notecheck_skip`.\n');
process.exit(2);

function stats() {   // 커밋 기록 data.json만 사이트 저장소 main에 올림
  // 사이트 저장소: seilsci.github.io로 옮겼으면 그쪽(tools/commit_stats.py), 아니면 stock-score(tools/dev/)
  let ss = path.join(parent, 'seilsci.github.io'), py = path.join(ss, 'tools/commit_stats.py');
  if (!fs.existsSync(py)) { ss = path.join(parent, 'stock-score'); py = path.join(ss, 'tools/dev/commit_stats.py'); }
  if (!fs.existsSync(py)) return;
  const gd = sh('git rev-parse --git-dir', ss); if (!gd) return;
  const gdir = path.resolve(ss, gd), tmp = path.join(gdir, 'cs_data.json'), env = 'GIT_INDEX_FILE="' + path.join(gdir, 'cs_index') + '" ';
  for (let i = 0; i < 2; i++) {
    sh('git fetch -q origin main', ss);
    const prev = sh('git show origin/main:commits/data.json', ss) || '';
    try { fs.writeFileSync(tmp, prev); } catch (e) { return; }
    if (sh(`python3 "${py}" --out "${tmp}"`, ss) === null) return;
    const now = fs.readFileSync(tmp, 'utf8'), body = s => s.replace(/"updated":"[^"]*",?/, '').trim();
    if (body(now) === body(prev)) return;   // 수가 그대로면 안 올림
    const blob = sh(`git hash-object -w "${tmp}"`, ss);
    if (!blob || sh(env + 'git read-tree origin/main', ss) === null) return;
    if (sh(env + `git update-index --add --cacheinfo 100644,${blob},commits/data.json`, ss) === null) return;
    const tree = sh(env + 'git write-tree', ss); if (!tree) return;
    const c = sh(`git commit-tree ${tree} -p origin/main -m "commit-stats: 커밋 기록 갱신(자동)"`, ss); if (!c) return;
    if (sh(`git push -q origin ${c}:refs/heads/main && echo y`, ss) === 'y') return;   // 거절(그새 main이 바뀜)되면 한 번 더
  }
}
