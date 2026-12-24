#!/usr/bin/env node
// 파일 하나하나 점검: 문법 · 없는 이름 · 같은 이름 두 번 · 이번에 안 쓰게 된 이름 · 이번에 어긴 구조(shape.js) · 줄 끝이 뒤집힘 · 합치다 남은 표시 · 비어 버린 파일 · 넣으면 안 되는 파일과 비밀값 · 화면을 혼자 여는 시험
// 언제: 올리기 전 훅(precheck.js)이 바뀐 파일만 넘겨 저절로 돌림(PR 점검도). 10곳 같은 파일(원본 household-ledger, common_sync.py가 복사)
//   만든 까닭(2026-12-23): 한 화면에서 두 기능이 같은 이름을 써 창에 'undefined'가 찍힌 것, 지운 변수를 한 곳이 아직 쓰던 것, 파이썬으로 고치다 .gs 줄 끝이 통째로 바뀐 것을 시험이 못 잡음
// 쓰는 법: node .claude/hooks/filecheck.js [--base=<견줄 커밋, 없으면 HEAD>] [파일 …]   파일을 안 주면 저장소 전체, '-'면 표준 입력에서 한 줄에 하나
//          node .claude/hooks/filecheck.js --unused [파일 …]          전부터 안 쓰던 함수·변수 후보까지(지우기 전에 문맥을 봄). 다른 파일이 부를 수 있는 것(서버 .gs·화면이 없는 .js의 맨 위 이름, 공통 코드 자리)은 빼고
// 통과 기준: '문제 0', 종료 코드 0. 틀리게 막을 때 — 브라우저에 원래 있는 이름: names.js의 WEB에 더함 / 시험 도구가 화면에 넘기는 함수: 그 파일에 /* global 이름, … */ / 일부러 바꾼 줄 끝: 커밋 제목에 '줄 끝'
// 차례: 읽기(파일과 견줄 커밋의 내용을 한 번에) → 점검(종류마다) → 말하기. 이름 보기는 names.js, 구조 보기는 shape.js, 파이썬·yml은 filecheck.py, .sh는 bash -n. 서버(.gs)의 없는 이름은 tools/test/gs_check.js가 봄(여기서는 문법과 같은 폴더에 같은 이름만)
const { spawnSync, execFileSync } = require('child_process'), fs = require('fs'), path = require('path'), vm = require('vm');
if (require.main === module && !process.execArgv.includes('--expose-internals')) process.exit(spawnSync(process.execPath, ['--expose-internals', __filename, ...process.argv.slice(2)], { stdio: 'inherit' }).status);
const { Names, parse } = require('./names.js'), { shape } = require('./shape.js');

const git = (a, inp) => execFileSync('git', ['-c', 'core.quotePath=false', ...a], { input: inp, maxBuffer: 2e9, stdio: ['pipe', 'pipe', 'ignore'] }), lines = b => String(b).split('\n').filter(Boolean);
const SKIP = /(^|\/)(gnuboard5|node_modules|vendor)\/|\.min\.js$/;   // 남이 만든 것
const NEVER = [[/(^|\/)(__pycache__|node_modules)\/|\.(pyc|pyo|orig|rej|swp)$|(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$|(^|\/)~\$/, '만들다 남은 파일'], [/(^|\/)-|\s$/, '파일 이름이 이상함(명령의 옵션이 파일로 만들어진 것?)'], [/(^|\/)(\.clasprc\.json|\.env|credentials\.json|token\.json)$/, '비밀값이 든 파일']];
const SECRET = [[/docs\.google\.com\/spreadsheets\/d\/[\w-]{30,}/, '시트 링크'], [/\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{30,})/, 'GitHub 토큰'], [/\bAIza[\w-]{35}/, '구글 키'], [/\bya29\.[\w-]{30,}|"refresh_token"\s*:\s*"[^"]{20,}"/, '구글 로그인 값'], [/\b\d{8,10}:AA[\w-]{32,}/, '텔레그램 토큰'], [/discord(app)?\.com\/api\/webhooks\/\d+\/[\w-]{30,}/, '디스코드 웹훅'], [/\bsk-ant-[\w-]{20,}/, 'Claude 키'], [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, '개인 키']];
const CODE = /\.(js|gs|html?|css|py|sh|yml|json|bas|cls|ps1|bat|php|md)$/;
const eol = t => { const n = t.split('\n').length - 1, r = t.split('\r\n').length - 1; return !n || (r && r < n) ? '' : r ? 'CRLF' : 'LF'; };

const bad = [], say = (f, line, m) => bad.push(f + (line ? ':' + line : '') + '  ' + m), text = new Map();
const read = f => { if (!text.has(f)) { let t = null; try { const b = fs.readFileSync(f); if (!b.subarray(0, 8000).includes(0)) t = b.toString('utf8'); } catch (e) { } text.set(f, t); } return text.get(f); };   // 글이 아니면(그림 등)·없으면 null
// 견줄 커밋에 있던 내용 {파일: 글} — 한 번에 받음
function before(base, files) {
  const raw = git(['cat-file', '--batch'], files.map(f => base + ':' + f).join('\n') + '\n'), out = new Map(); let i = 0;
  files.forEach(f => { const j = raw.indexOf(10, i), h = raw.toString('utf8', i, j).split(' '); i = j + 1; if (h[h.length - 1] === 'missing' || h[1] !== 'blob') return; const n = +h[2]; out.set(f, raw.toString('utf8', i, i + n)); i += n + 1; });
  return out;
}

// ── 글 전체 ──
function plain(files, base) {
  const old = before(base, files), okEol = /줄 끝/.test(git(['log', '--format=%s', base + '..HEAD']));
  files.forEach(f => {
    NEVER.forEach(([re, m]) => { if (re.test(f)) say(f, 0, m); }); const t = read(f); if (t === null) return;
    const was = old.get(f), a = was === undefined ? '' : eol(was), b = eol(t);
    if (a && b !== a && t.includes('\n') && !okEol) say(f, 0, '줄 끝이 바뀜: ' + a + ' → ' + (b || '섞임') + '(고치는 도구가 파일을 통째로 다시 씀 → 원래대로)');
    if (was && was.trim() && !t.trim() && CODE.test(f)) say(f, 0, '빈 파일이 됨');
    const m = /^<{7} [^\n]*\n[^]*?^={7}\r?\n[^]*?^>{7} /m.exec(t); if (m) say(f, t.slice(0, m.index).split('\n').length, '합치다 남은 표시(<<<<<<<)');
    SECRET.forEach(([re, n]) => { const x = re.exec(t); if (x && !(was && was.includes(x[0]))) say(f, t.slice(0, x.index).split('\n').length, n + '이(가) 들어 있음'); });
    if (/\.(js|py)$/.test(f) && !/(^|\/)(page|lighthouse)\.js$/.test(f)) { const x = /\bchromium\.launch|\bsync_playwright\(/.exec(t); if (x) say(f, t.slice(0, x.index).split('\n').length, '브라우저를 직접 엶: 공통 page.js의 openPage로(바깥 요청을 막음 — 시험 판 23개가 진짜 기록 시트에 들어간 적 있음)'); }
    if (/\.json$/.test(f) && t.trim()) try { JSON.parse(t.replace(/^\uFEFF/, '')); } catch (e) { say(f, 0, 'JSON 오류: ' + e.message.slice(0, 100)); }
    if (/\.sh$/.test(f)) { const z = spawnSync('bash', ['-n', f], { encoding: 'utf8' }); if (z.status) say(f, 0, z.stderr.trim().split('\n')[0]); }
  });
}
// ── 화면·스크립트 ── 한 화면에서 도는 것끼리(안에 적은 스크립트 + 부르는 파일 + onclick 글), 한 폴더의 .gs끼리, 나머지 .js는 파일마다 이름을 같이 봄
const pageOf = f => {   // 화면이 부르는 순서대로 [{name, code, line, how}]
  const t = read(f).replace(/<!--[^]*?-->/g, m => m.replace(/[^\n]/g, ' ')).replace(/<\?[^]*?\?>/g, m => '0' + m.slice(1).replace(/[^\n]/g, ' ')), out = [], ln = i => t.slice(0, i).split('\n').length; let rest = t;
  for (const m of t.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)) {
    rest = rest.slice(0, m.index) + m[0].replace(/[^\n]/g, ' ') + rest.slice(m.index + m[0].length); const src = /\bsrc\s*=\s*["']?([^"'\s>?#]+)/i.exec(m[1]), type = (/\btype\s*=\s*["']?([^"'\s>]+)/i.exec(m[1]) || [])[1] || '';
    if (type && !/javascript|module|^text\/plain$/i.test(type)) continue;   // text/plain = 가계부처럼 코드를 글로 두었다가 자료를 받은 뒤 돌리는 것
    if (!src) out.push({ name: f, code: m[2], line: ln(m.index + m[0].indexOf('>') + 1), how: /module/i.test(type) ? 'module' : '' });
    else if (!/^(https?:)?\/\//.test(src[1])) { const p = src[1][0] === '/' ? src[1].slice(1) : path.posix.join(path.posix.dirname(f), src[1]); if (read(p) !== null) out.push({ name: p, code: read(p), line: 1, how: /module/i.test(type) ? 'module' : '' }); }
  }
  for (const m of rest.matchAll(/\son[a-z]+\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) out.push({ name: f, code: (m[1] === undefined ? m[2] : m[1]).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'), line: ln(m.index), how: 'on' });
  return out;
};
function scripts(files, unused) {
  const done = new Set(), saw = new Set();
  const unit = (parts, part) => {   // part: 다른 조각과 합쳐야 이름이 다 있는 것(없는 이름은 안 봄)
    const N = new Names(); let ok = !!parse;
    parts.forEach(p => {
      done.add(p.name);
      try { if (parse) N.add(p, p.how); else if (!p.how) new vm.Script(p.code.replace(/^#!.*/, '')); } catch (e) { ok = false; const pos = e.pos === undefined ? 0 : e.pos - (p.how === 'on' ? 18 : 0); say(p.name, p.line + p.code.slice(0, Math.max(0, pos)).split('\n').length - 1, '문법 오류: ' + e.message.replace(/ \(\d+:\d+\)$/, '')); }
    });
    if (!ok) return;
    const where = a => a.file.line + a.file.code.slice(0, Math.max(0, a.pos - (a.file.cut || 0))).split('\n').length - 1;
    const common = a => { const c = a.file.code, i = c.indexOf('/*@common '), j = c.indexOf('/*@common-end*/'); return i >= 0 && a.pos > i && a.pos < j; };
    N.problems().concat(unused ? N.unused(part).filter(([a]) => !common(a)) : []).forEach(([a, m, b]) => { if (part && /^어디에도/.test(m)) return; const l = where(a), k = a.file.name + l + m; if (saw.has(k)) return; saw.add(k); say(a.file.name, l, m + (b ? ' (앞의 것 ' + (b.file.name === a.file.name ? '' : b.file.name + ':') + where(b) + '줄)' : '')); });
  };
  const empty = f => /\/\*@common [^\n]*\*\/\s*\/\*@common-end\*\//.test(read(f));   // 공통 화면 코드 자리가 아직 빈 원본(만든 화면은 build_test.js가 봄)
  const pages = files.filter(f => /\.html?$/.test(f) && read(f)); pages.forEach(f => unit(pageOf(f), empty(f)));
  const js = files.filter(f => /\.js$/.test(f) && read(f) !== null && !done.has(f)), node = f => /\brequire\(|\bmodule\.exports\b|^#!/.test(read(f));
  js.filter(node).forEach(f => unit([{ name: f, code: read(f), line: 1, node: true }]));
  const loose = js.filter(f => !node(f)), all = loose.length ? lines(git(['ls-files', '*.html', '*.htm'])).filter(f => !SKIP.test(f)) : [];   // 화면이 부르는 파일: 그 파일을 부르는 첫 화면과 같이 봄
  loose.forEach(f => { if (done.has(f)) return; const p = all.find(h => read(h) && read(h).includes(path.basename(f)) && pageOf(h).some(x => x.name === f)); unit(p ? pageOf(p) : [{ name: f, code: read(f), line: 1 }], !p); });
  if (fs.existsSync('tools/test/gs_check.js') && !unused) return;   // 서버 파일의 문법·이름은 그 시험이 공통 파일까지 합쳐 봄
  [...new Set(files.filter(f => /\.gs$/.test(f)).map(f => path.dirname(f)))].forEach(d => unit(fs.readdirSync(d).filter(x => x.endsWith('.gs')).map(x => path.posix.join(d, x)).filter(f => read(f) !== null).map(f => ({ name: f.replace(/^\.\//, ''), code: read(f), line: 1 })), true));
}
// 이번에 안 쓰게 된 이름(규칙 "안 쓰게 된 것은 그때 지우고"): 지금 안 쓰이는 것 가운데 견줄 커밋에서는 쓰였거나 없던 것만 → 전부터 있던 것 때문에 막지 않음
function fresh(files, base) {
  const had = bad.splice(0), key = l => l.replace(/:\d+ /, ' '), look = () => { scripts(files, true); return bad.splice(0).filter(l => l.includes('  안 씀? ')); }, now = look();
  if (now.length) { const old = before(base, files); files.forEach(f => text.set(f, old.has(f) ? old.get(f) : null)); const was = new Set(look().map(key)); had.push(...now.filter(l => !was.has(key(l))).map(l => l + ' — 이번 변경으로 쓰는 곳이 없음(지움)')); }
  bad.push(...had);
}
// 이번에 구조를 어긴 것(shape.js: 시트를 하나씩 부름·역할이 아닌 파일이 시트를 만짐·주석과 머리말 없음). 걸린 것이 있을 때만 견줄 커밋의 같은 종류 파일을 모두 읽어,
// 그 파일에 전부터 있던 것과 이번에 고치거나 지운 다른 파일에서 옮겨 온 것은 빼고 말함(옛 코드 때문에 막지 않음)
function shaped(files, base) {
  const want = files.filter(f => /\.(gs|js|py|sh|ps1)$/.test(f)), gs = want.some(f => /\.gs$/.test(f)) ? lines(git(['ls-files', '*.gs'])) : [];
  let now = shape(want, new Map([...new Set(want.concat(gs))].map(f => [f, read(f)]).filter(x => x[1]))); if (!now.length) return;
  const ext = new Set(now.map(x => path.extname(x.file))), all = lines(git(['ls-tree', '-r', '--name-only', base])).filter(f => ext.has(path.extname(f)) && !SKIP.test(f));
  const old = shape(all, before(base, all)).filter(x => x.key !== '머리말').concat(all.map(file => ({ file, key: '머리말' }))), take = same => { now = now.filter(x => { const i = old.findIndex(o => o.key === x.key && same(o, x)); if (i >= 0) old.splice(i, 1); return i < 0; }); };
  take((o, x) => o.file === x.file); take((o, x) => (x.key !== '머리말' && files.includes(o.file)) || (!fs.existsSync(o.file) && (x.key !== '머리말' || path.basename(o.file) === path.basename(x.file)))); now.forEach(x => say(x.file, x.line, x.say));
}

function main() {
  const a = process.argv.slice(2), base = (a.find(x => x.startsWith('--base=')) || '--base=HEAD').slice(7), named = a.filter(x => !x.startsWith('--')); process.chdir(String(git(['rev-parse', '--show-toplevel'])).trim());
  const files = (named[0] === '-' ? lines(fs.readFileSync(0)) : named.length ? named : lines(git(['ls-files']))).filter(f => !SKIP.test(f) && fs.existsSync(f) && fs.statSync(f).isFile() && fs.statSync(f).size < 3e6);
  plain(files, base); scripts(files, a.includes('--unused')); if (!a.includes('--unused') && a.some(x => x.startsWith('--base='))) { shaped(files, base); fresh(files, base); }   // fresh는 읽어 둔 글을 옛것으로 바꿔 놓으므로 맨 나중
  const py = files.filter(f => /\.(py|ya?ml)$/.test(f)); if (py.length) { const z = spawnSync('python3', [path.join(__dirname, 'filecheck.py')], { input: py.join('\n'), encoding: 'utf8' }); if (z.error) console.error('(파이썬이 없어 .py·.yml은 못 봄)'); else lines(z.stdout).concat(z.status > 1 ? ['filecheck.py  ' + z.stderr.trim().split('\n').pop()] : []).forEach(l => bad.push(l)); }
  if (!parse) console.error('(이 노드에는 파서가 없어 이름은 못 보고 문법만 봄)');
  bad.forEach(l => console.log(l)); console.log('파일 ' + files.length + '개 · 문제 ' + bad.length); process.exitCode = bad.length ? 1 : 0;
}
main();
