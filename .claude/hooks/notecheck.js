#!/usr/bin/env node
// 답 끝 확인 훅(Claude Code Stop) — 10곳 같은 파일(원본 household-ledger, `python3 tools/dev/common_sync.py --apply`가 복사)
// 언제: Claude가 답을 끝내려 할 때마다 저절로(2026-12-17 사용자 "작업 끝날 때 기록 빠졌는지 확인하는 훅 만들어줘")
// 막는 것(한 번, 종료 2): Claude 커밋(병합·제목 끝 '(자동)'은 빼고) 가운데
//   · 코드·화면이 바뀐 커밋 수보다 notes/작업기록.md에 더한 줄이 적음(2026-12-18 사용자 "무언가 커밋을 하면 그때 한일을 요약해서 별도 파일에 기록을 날짜와 함께 남겨줘")
//   · GitHub 어느 브랜치에도 없는 커밋(2026-12-23 사용자 "단계가 끝날 때마다 작업 브랜치에 올려 줘. 한도가 갑자기 차도 남게")
//   안 막는 것: 커밋 안 한 변경(물어보려고 멈춘 중간 작업), 같은 답에서 두 번째(stop_hook_active). 기록이 필요 없는 변경이면 까닭을 답에 쓰고 `touch .git/notecheck_skip` → 한 번 통과
// 차례: ① 나란히 있는 저장소마다 지난 확인 뒤의 커밋 읽기(동시에) → ② 검사 → ③ 맞으면 .git/notecheck_ok에 HEAD(다음엔 그 뒤만, 처음엔 오늘 커밋부터), 틀리면 알림
//   → ④ 올린 main이 바뀌었으면 커밋 기록(seilsci.github.io 첫 화면) 자료를 새로 세어 그 파일만 올림(실패해도 막지 않음, 그 저장소가 옆에 없으면 Actions가 셈)
// 시험: node tools/test/hook_test.js(household-ledger). 손으로: echo '{}' | node .claude/hooks/notecheck.js; echo $?   (0 = 통과·해당 없음, 2 = 막음)
const { execFile } = require('child_process'), fs = require('fs'), path = require('path');

const LOG = 'notes/작업기록.md', AUTO = /\(자동(, [^)]*)?\)\s*$/;
const REC = /^(notes\/|CLAUDE\.md$|docs\/(NOTES|LESSONS[^/]*|EXP-ORDER|DESIGN)\.md$|\.claude\/skills\/)/;   // 기록 파일
const SKIP = /^(queue\/|result\/|data\/|data\.json$|(household|todo|flight)\/|\.github\/workflows\/.*\.lock$)|(^|\/)(package-lock\.json|sitemap\.xml)$/;   // 기록 없어도 되는 파일: 자동·자료, 만들어 낸 화면(기록은 원본 저장소에)

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return ''; } }, write = (f, t) => { try { fs.writeFileSync(f, t); } catch (e) { } };
// 명령을 돌려 나온 글(실패하면 null)
const run = (cwd, cmd, args, env) => new Promise(z => execFile(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1e8, env: { ...process.env, ...env } }, (e, out) => z(e ? null : out.trim())));
const git = (cwd, args, env) => run(cwd, 'git', ['-c', 'core.quotePath=false', ...args], env);

// 저장소 하나의 지난 확인 뒤 Claude 커밋 [{id, files: [[더한 줄 수, 뺀 줄 수, 파일]]}]과 안 올린 커밋 수
async function look(root, since) {
  const dir = await git(root, ['rev-parse', '--absolute-git-dir']), head = dir && await git(root, ['rev-parse', 'HEAD']); if (!head) return null;
  const okf = path.join(dir, 'notecheck_ok'), skip = path.join(dir, 'notecheck_skip'), mark = read(okf).trim(), who = '%an %(trailers:key=Co-Authored-By,valueonly,separator=;)', mine = s => /claude/i.test(s || '');
  const inside = (a, b) => git(root, ['merge-base', '--is-ancestor', a, b]).then(z => z !== null), after = mark && await inside(mark, 'HEAD'), before = mark && !after && await inside('HEAD', mark);   // before = 옛 브랜치로 옮겨 온 것(새 커밋 없음, 표시도 뒤로 안 돌림)
  const from = after || before ? [mark + '..HEAD'] : ['--since=' + since, 'HEAD'];
  const [log, away] = await Promise.all([git(root, ['log', ...from, '--no-merges', '--no-renames', '--numstat', '--format=%x01%h%x09' + who + '%x09%s']), git(root, ['log', 'HEAD', '--not', '--remotes=origin', '--no-merges', '--format=' + who])]);
  const commits = (log || '').split('\x01').filter(Boolean).map(t => { const [h, ...f] = t.split('\n'), [id, by, title] = h.split('\t'); return { id, by, title, files: f.filter(Boolean).map(l => l.split('\t')) }; }).filter(c => mine(c.by) && !AUTO.test(c.title));
  const has = await git(root, ['rev-parse', '--verify', '-q', 'origin/main']) !== null;
  return { root, name: path.basename(root), okf, skip, head: before ? mark : head, commits, away: has ? (away || '').split('\n').filter(mine).length : 0 };
}
// 빠진 것(없으면 빈 목록)
function lacks({ commits, away, name }) {
  const work = c => c.files.some(([, , f]) => !REC.test(f) && !SKIP.test(f)), need = commits.filter(work), got = commits.flatMap(c => c.files).filter(f => f[2] === LOG).reduce((a, f) => a + +f[0], 0), out = [];
  if (got < need.length) { const no = need.filter(c => !c.files.some(f => f[2] === LOG)); out.push('- ' + name + ': 코드가 바뀐 커밋 ' + need.length + '개인데 ' + LOG + ' 줄은 ' + got + '개(' + no.slice(0, 3).map(c => c.id + ' ' + c.title.slice(0, 40)).join(' · ') + (no.length > 3 ? ' …' : '') + ')'); }
  if (away) out.push('- ' + name + ': 어디에도 안 올린 커밋 ' + away + '개');
  return out;
}

// 커밋 기록: 저장소들의 main이 지난번 셈과 다를 때만 다시 세어 data.json 하나를 사이트 저장소 main에 올림(임시 index로 origin/main 위에 커밋 → 작업 브랜치와 안 올린 작업은 안 건드림)
async function stats(roots, parent) {
  const site = path.join(parent, 'seilsci.github.io'), py = path.join(site, 'tools/commit_stats.py'), dir = fs.existsSync(py) && await git(site, ['rev-parse', '--absolute-git-dir']); if (!dir) return;
  const mains = async () => (await Promise.all(roots.map(r => git(r, ['rev-parse', 'origin/main'])))).join(' '), seen = path.join(dir, 'notecheck_main'), tmp = path.join(dir, 'cs_data.json'), env = { GIT_INDEX_FILE: path.join(dir, 'cs_index') };
  if (read(seen) === await mains()) return;
  const body = s => s.replace(/"updated":"[^"]*",?/, '').trim();
  for (let i = 0; i < 2; i++) {   // main이 그새 바뀌어 거절되면 한 번 더
    await git(site, ['fetch', '-q', 'origin', 'main']); const old = await git(site, ['show', 'origin/main:data.json']) || ''; write(tmp, old);
    if (await run(site, 'python3', [py, '--out', tmp]) === null) return;
    if (body(read(tmp)) === body(old)) break;   // 수가 그대로면 안 올림
    const blob = await git(site, ['hash-object', '-w', tmp]); if (!blob || await git(site, ['read-tree', 'origin/main'], env) === null || await git(site, ['update-index', '--add', '--cacheinfo', '100644,' + blob + ',data.json'], env) === null) return;
    const tree = await git(site, ['write-tree'], env), c = tree && await git(site, ['commit-tree', tree, '-p', 'origin/main', '-m', 'commit-stats: 커밋 기록 갱신(자동)']); if (!c) return;
    if (await git(site, ['push', '-q', 'origin', c + ':refs/heads/main']) !== null) break;
  }
  write(seen, await mains());
}

(async () => {
  let inp; try { inp = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch (e) { return; } if (inp.stop_hook_active) return;
  // 볼 저장소 = 지금 폴더의 저장소 + 나란히 있는, 이 훅을 가진 저장소(클라우드는 여러 저장소를 한 폴더에 둠)
  const base = process.env.CLAUDE_PROJECT_DIR || inp.cwd || process.cwd(), here = await git(base, ['rev-parse', '--show-toplevel']), parent = here ? path.dirname(here) : base;
  const roots = [...new Set([here, ...(fs.existsSync(parent) ? fs.readdirSync(parent) : []).map(n => path.join(parent, n)).filter(d => fs.existsSync(path.join(d, '.git')) && fs.existsSync(path.join(d, '.claude/hooks/notecheck.js')))])].filter(Boolean);
  const since = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00+09:00', R = (await Promise.all(roots.map(r => look(r, since)))).filter(Boolean), bad = [];
  R.forEach(r => { const pass = fs.existsSync(r.skip), l = pass ? [] : lacks(r); if (pass) fs.unlinkSync(r.skip); if (l.length) bad.push(...l); else write(r.okf, r.head + '\n'); });
  if (bad.length) {
    console.error('[답 끝 확인] 빠진 것이 있어요.\n' + bad.join('\n') + '\n→ 기록: ' + LOG + ' 맨 아래에 커밋마다 `- YYYY-MM-DD HH:MM(KST): 한 일(사용자 "말")` 한 줄(까닭·수치는 색인이 가리키는 notes, 규칙이면 CLAUDE.md).'
      + '\n→ 안 올린 커밋: 저장소마다 `cd 경로 && git push origin <작업 브랜치>`.\n→ 기록할 필요가 없는 변경이면 까닭을 답에 쓰고 그 저장소에서 `touch .git/notecheck_skip`.'); process.exitCode = 2; return;
  }
  if (R.some(r => r.commits.length)) await stats(roots, parent);
})();
