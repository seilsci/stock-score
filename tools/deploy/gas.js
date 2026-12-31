#!/usr/bin/env node
// 서버(Apps Script) 배포 한 벌 — 가계부·할 일·항공권·주식·디코더·업무일지 공통(원본은 household-ledger, 다른 저장소에는 tools/dev/common_sync.py --apply가 복사)
// 언제 썼나: 2026-12-22 서버를 역할별 파일로 나누면서. 그 전엔 배포 설정 5개가 명령을 따로 적어 두어 파일이 늘면 하나씩 고쳐야 했고, 올린 뒤 정말 도는지는 사람이 봐야 했음
// 하는 일(deploy): ① 편집기 코드·지금 버전을 받아 두고 지금 웹 앱을 한 번 불러 봄. 편집기에서 손으로 고친 것(= 배포된 버전과 다른 것)이 있으면 덮지 않고 멈춤
//                ② 저장소 파일(apps-common + 서버 폴더)로 통째로 바꿔 올리고 새 버전을 만듦(옛 버전은 그대로 남음)
//                ③ 새 버전을 확인용 주소(웹 앱 배포를 잠깐 하나 더 만들었다가 지움)에서 먼저 불러 답하는지 보고, 지금 판의 답과 견줌(실제 자료). 다른 칸 이름과 개수만 찍음
//                   — 뜻한 변경도 나오므로 멈추지는 않음 → 로그의 '앞 판과 답'을 사람이 봄(2026-12-22 사용자 "의도해서 바꾼 것 말고는 화면과 결과가 전과 같아야 해")
//                ④ 쓰던 주소에 새 버전을 걸고 불러 새 판이 답하는지 봄(바꾼 뒤 4~60초는 구글이 옛 판·새 판을 번갈아 답함 → 그동안은 4분까지 기다림) ⑤ 안 되면 받아 둔 코드·앞 버전으로 되돌리고 실패로 끝냄
// 판 번호: config.gs의 BUILD_ 값을 올릴 때 코드 내용으로 만든 번호로 바꿔 넣음 → 코드가 바뀌면 서버 저장본(6시간)을 저절로 버림(손으로 번호 올리는 것을 잊을 일이 없음)
// 쓰는 법: GitHub Actions(.github/workflows/deploy-apps-script.yml)에서만 — node tools/deploy/gas.js <deploy|check|pull|back|diff|bench> [서버 이름…]
//          check = 지금 배포된 버전 번호·편집기와 저장소가 같은지 보기만 · pull = 편집기에서 고친 것을 저장소 폴더로(커밋은 워크플로가) · 이름을 비우면 전부(BEFORE = 앞 커밋이 있으면 그 뒤로 바뀐 서버만)
//          back 가계부=255 = 그 버전으로 되돌림(편집기 코드·웹 앱 둘 다). 버전 번호는 배포 로그와 notes/작업기록.md에(2026-12-22 사용자 "적어 둔 버전으로 되돌리고")
//          diff 가계부=255 = 그 버전(확인용 주소로 잠깐)과 지금 웹 앱의 답을 실제 자료로 견주기만 함(아무것도 안 바꿈)
//          bench 시트=<ID> 가계부=258 가계부 = 저장·열기 시간을 가짜 자료를 넣은 시험용 시트에서 재기(bench.js 머리말)
//          손으로 돌린 deploy는 편집기에서 고친 것도 덮음(덮기 전에 그 코드를 버전으로 남겨 둠)
// 업무일지(웹 앱 없음, 시트 메뉴가 편집기 코드를 바로 씀)는 ③~⑤ 대신 올린 뒤 편집기를 다시 읽어 저장소와 같은지 봄. 편집기에서 고친 것 = 앞 커밋(BEFORE)의 파일과 다른 것(배포된 버전이 없어서) → 있으면 덮지 않고 멈춤
//          (2026-12-23까지는 clasp push --force: 편집기에서 고친 것을 말없이 덮었고, 도구만 바뀐 push에도 돌았음)
// 통과 기준: 서버마다 '✔ … 새 판이 답함'(업무일지는 '✔ 편집기에 올림'), 종료 코드 0. 시험: node tools/deploy/gas_test.js(가짜 구글)
// 구글 API를 바로 부름(clasp 설치 20초 없음). 비밀값·스크립트 ID·웹 앱 주소·응답 내용은 찍지 않음(크기·시간·오류 글만)
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const E = process.env, ROOT = E.GITHUB_WORKSPACE || process.cwd(), G = E.GAS_TEST;   // GAS_TEST = 시험용 가짜 구글 주소
const API = (G || 'https://script.googleapis.com') + '/v1/projects/', LOGIN = (G || 'https://oauth2.googleapis.com') + '/token', WEB = (G || 'https://script.google.com') + '/macros/s/';
// same = 앞 판과 답을 견줄 읽기 [함수, 인자…](get 서버는 주소 뒤에 붙이는 말). 시트에 쓰거나 바깥에 묻는 함수는 넣지 않음
// 저장소 → 서버 이름 → dir 서버 폴더, id·dep·key = Secrets 이름, call = 확인으로 부를 읽기 함수(키로 doPost), get = 키 없는 서버는 이 주소로 GET(want = 기대하는 답, 답이 JSON이면 b = 판 번호), html = 화면 파일 이름과 만드는 도구, also = 이 파일들이 바뀌어도 배포, clasp = 스크립트 ID가 Secrets 대신 저장소의 .clasp.json에 있음, lib = apps-common/ 말고 함께 올리는 공통 폴더(시트 코드 셋은 sheet-common/, 건틀릿 두 시트는 같은 폴더). 폴더가 아직 저장소에 없으면 '전부'에서 빠지고, 이름을 적어 pull하면 설정 파일까지 모두 가져와 만듦
const YM = n => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 7); };
const TARGETS = {
  'household-ledger': {
    가계부: { dir: 'apps-script', id: 'SCRIPT_ID', dep: 'DEPLOYMENT_ID', key: 'HH_KEY', call: 'homeBoot', same: [['homeBoot'], ['homeLoan'], ['homeFc'], ['todoHh'], ['homeTxns', YM(-13), YM(1), ''], ['txChunks']], html: ['Index', 'tools/pages/build.py'], also: /^tools\/pages\/(common\.js|common-end\.html)$/ },
    할일: { dir: 'apps-todo', id: 'TD_SCRIPT_ID', dep: 'TD_DEPLOYMENT_ID', key: 'TD_KEY', call: 'tdBoot', same: [['tdBoot']] },
    건틀릿: { dir: 'sheet-gauntlet', id: 'GT_SCRIPT_ID', lib: 'sheet-common' }, 퓨리: { dir: 'sheet-gauntlet', id: 'FU_SCRIPT_ID', lib: 'sheet-common' }, 카헌트: { dir: 'sheet-carhunt', id: 'CH_SCRIPT_ID', lib: 'sheet-common' }
  },
  'flight-tracker': { 항공권: { dir: 'apps-flight', id: 'FL_SCRIPT_ID', dep: 'FL_DEPLOYMENT_ID', key: 'FL_KEY', call: 'flightBoot', same: [['flightBoot']] } },
  'stock-score': { 주식: { dir: 'apps-script', id: 'SCRIPT_ID', dep: 'DEPLOYMENT_ID', get: '?lite=1', same: ['?lite=1', '?ch=1', '?pre=1', '?all=1', ''], want: t => Array.isArray(JSON.parse(t).rows) } },
  'decoder-helper': { 디코더: { dir: 'apps-script', id: 'SCRIPT_ID', dep: 'DEPLOYMENT_ID', get: '', want: t => t.trim() === 'ok' } },
  'seil-ledger-appscript': { 업무일지: { dir: '.', clasp: true, also: /^([^/]+\.gs|appsscript\.json|\.clasp\.json)$/ } }
};
const WAIT = 5000, LATE = 240e3;   // 다시 부르기 사이 · 옛 판이 답하는 동안 기다리는 끝(4분)
const sleep = ms => new Promise(z => setTimeout(z, G ? 5 : ms)), sayOf = nm => s => console.log('[' + nm + '] ' + s), EXT = { SERVER_JS: '.gs', HTML: '.html', JSON: '.json' }, BUILD_RE = /(var BUILD_ = ')[^']*(')/;

// ---------- 구글 API ----------
// 요청 하나. 통신이 잠깐 끊기면 두 번 더(2026-12-22, 전엔 한 번만 끊겨도 배포가 실패로 끝나 되돌아갔음). once = 되풀이하면 두 개가 생기는 요청이라 한 번만
async function call(url, o, once) {
  for (let n = 1; ; n++) try { return await fetch(url, o); } catch (e) { if (once || n > 2) throw new Error('연결이 끊김(' + ((e.cause && e.cause.code) || e.message) + ')'); await sleep(3000 * n); }
}
let TOKEN = '';
// Secrets의 로그인 정보로 구글 통행증(access token)을 새로 받음
async function login() {
  if (!E.CLASPRC_JSON) throw new Error('Secrets에 CLASPRC_JSON이 없어요.');
  const c = JSON.parse(E.CLASPRC_JSON), t = c.token || (c.tokens && c.tokens.default) || c, o = c.oauth2ClientSettings || {};
  const r = await call(LOGIN, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: o.clientId || t.client_id, client_secret: o.clientSecret || t.client_secret }) });
  const j = await r.json().catch(() => ({})); if (!j.access_token) throw new Error('구글 로그인 실패(' + (typeof j.error === 'string' ? j.error : 'HTTP ' + r.status) + ') — CLASPRC_JSON을 새로 받아야 해요(household-ledger notes/00 요청 카드).');
  TOKEN = j.access_token;
}
async function api(method, url, body) {   // 구글이 잠깐 바쁘면(429·5xx) 두 번 더. POST = 버전·확인용 배포 만들기(끊겨도 만들어졌을 수 있어 다시 안 함)
  for (let n = 1; ; n++) {
    const r = await call(API + url, { method, headers: { authorization: 'Bearer ' + TOKEN, 'content-type': 'application/json' }, body: body && JSON.stringify(body) }, method === 'POST'), j = await r.json().catch(() => ({}));
    if (r.ok || (method === 'DELETE' && r.status === 404)) return j;   // 지울 것이 이미 없으면 된 것(끊긴 앞 요청이 지웠음)
    if (n < 3 && (r.status === 429 || r.status >= 500)) { await sleep(3000 * n); continue; }
    const m = String((j.error && j.error.message) || 'HTTP ' + r.status), d = ((j.error && j.error.details) || []).map(x => (x.errorMessage || x.description || '') + ((x.scriptStackTraceElements || [])[0] ? ' ' + JSON.stringify(x.scriptStackTraceElements[0]) : '')).filter(Boolean).join(' ');
    throw new Error(m + (d ? ' ' + d : '') + (/200 versions/.test(m) ? ' — 편집기 → 배포 → 배포 관리 옆 버전 기록에서 옛 버전을 지워 주세요(notes/08).' : ''));
  }
}

// ---------- 저장소 파일 → 편집기 파일 ----------
const libOf = t => t.lib || 'apps-common';   // 그 서버와 함께 올리는 공통 폴더(없는 저장소면 건너뜀)
function local(t, manifest, root = ROOT) {
  const files = [], add = (name, type, source) => files.push({ name, type, source }), dirs = [libOf(t), t.dir].map(d => path.join(root, d)).filter(d => fs.existsSync(d));
  const own = path.join(root, t.dir, 'appsscript.json'); add('appsscript', 'JSON', fs.existsSync(own) ? fs.readFileSync(own, 'utf8') : manifest);   // 없으면 편집기 설정 그대로
  dirs.forEach(d => fs.readdirSync(d).filter(f => /\.gs$/.test(f) || (/\.html$/.test(f) && !t.html)).sort().forEach(f => add(f.replace(/\.\w+$/, ''), /\.gs$/.test(f) ? 'SERVER_JS' : 'HTML', fs.readFileSync(path.join(d, f), 'utf8'))));
  if (t.html) { const out = path.join(require('os').tmpdir(), 'gas-' + process.pid + '.html'); execFileSync('python3', [t.html[1], '--gas=' + out], { cwd: root }); add(t.html[0], 'HTML', fs.readFileSync(out, 'utf8')); fs.unlinkSync(out); }
  const names = files.map(f => f.name), dup = names.filter((n, i) => names.indexOf(n) !== i); if (dup.length) throw new Error('공통 파일과 이름이 겹쳐요: ' + dup.join(', '));
  if (files.length < 2) throw new Error(t.dir + '에 .gs 파일이 없어요.');
  files[0].source = withSheets(files[0].source, files);
  const build = crypto.createHash('md5').update(JSON.stringify(files.map(f => [f.name, f.source.replace(BUILD_RE, '$1$2')]))).digest('hex').slice(0, 8);
  let has = false; files.forEach(f => { if (f.type === 'SERVER_JS' && BUILD_RE.test(f.source)) { f.source = f.source.replace(BUILD_RE, '$1' + build + '$2'); has = true; } });
  return { files, build: has ? build : '' };
}
// Sheets API(고급 서비스)를 쓰는 코드인데 편집기 설정에 꺼져 있으면 켬(주식은 2026-12-22까지 꺼져 있어 늘 느린 기존 방식으로 돌았음). 권한은 SpreadsheetApp과 같은 '스프레드시트'라 새로 허용할 것 없음
function withSheets(src, files) {
  if (!files.some(f => f.type === 'SERVER_JS' && /\bSheets\.Spreadsheets\b/.test(f.source))) return src;
  const m = JSON.parse(src || '{}'), d = m.dependencies = m.dependencies || {}, L = d.enabledAdvancedServices = d.enabledAdvancedServices || []; if (L.some(x => x.userSymbol === 'Sheets')) return src;
  L.push({ userSymbol: 'Sheets', version: 'v4', serviceId: 'sheets' }); return JSON.stringify(m, null, 2);
}
// 앞 커밋(BEFORE)을 한 번만 받음. 없거나 못 받으면 ''
const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); let PREV;
function prev() { if (PREV === undefined) try { PREV = ''; if (/[1-9a-f]/.test(E.BEFORE || '')) { git('fetch', '-q', '--depth=1', 'origin', E.BEFORE); PREV = E.BEFORE; } } catch (e) { } return PREV; }
// 앞 커밋의 저장소 파일 = 배포된 버전이 없는 서버(업무일지)에서 지난번에 올린 것. 앞 커밋을 못 받으면 null
function past(t) {
  const d = fs.mkdtempSync(path.join(require('os').tmpdir(), 'gas-'));
  try { fs.writeFileSync(d + '/a.tar', git('archive', prev())); fs.mkdirSync(d + '/r'); execFileSync('tar', ['-xf', d + '/a.tar', '-C', d + '/r']); return local(t, '', d + '/r').files; } catch (e) { return null; } finally { fs.rmSync(d, { recursive: true, force: true }); }
}
// 달라진 파일 목록(글, 없으면 ''): 글자가 다른 것만(판 번호·줄 끝 빈칸·설정 파일의 줄 맞춤은 안 봄). W = [새로 생긴 것, 달라진 것, 없어진 것]을 부르는 말
function changes(from, to, W) {
  const sorted = v => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, k) => (o[k] = sorted(v[k]), o), {}) : v;
  const norm = f => { if (f.type === 'JSON') try { return JSON.stringify(sorted(JSON.parse(f.source)), null, 1); } catch (e) { } return String(f.source || '').replace(BUILD_RE, '$1$2').replace(/\r/g, '').trimEnd(); }, A = new Map(from.map(f => [f.name, f])), B = new Map(to.map(f => [f.name, f])), out = [[], [], []];
  B.forEach((f, n) => { const a = A.get(n), x = n + (EXT[f.type] || ''); if (!a) return out[0].push(x); if (norm(a) === norm(f)) return;
    const p = norm(a).split('\n'), q = norm(f).split('\n'), cnt = (L, M) => { const m = new Map(); M.forEach(s => m.set(s, (m.get(s) || 0) + 1)); return L.filter(s => { const c = m.get(s) || 0; if (c) m.set(s, c - 1); return !c; }).length; };
    out[1].push(x + '(+' + cnt(q, p) + ' −' + cnt(p, q) + '줄)'); });
  A.forEach((f, n) => { if (!B.has(n)) out[2].push(n + (EXT[f.type] || '')); });
  return out.map((L, i) => L.length ? W[i] + ': ' + L.join(', ') : '').filter(Boolean).join(' · ');
}
// 권한이 필요한 구글 서비스 가운데 새로 쓰는 것(있으면 시트에서 한 번 권한 허용이 필요할 수 있음)
const services = files => new Set(files.filter(f => f.type === 'SERVER_JS').flatMap(f => f.source.replace(/\/\/.*$/gm, '').match(/\b(SpreadsheetApp|UrlFetchApp|MailApp|GmailApp|DriveApp|ScriptApp|CalendarApp|DocumentApp|FormApp|SlidesApp)(?=\.)/g) || []));

// ---------- 웹 앱을 실제로 불러 보기: 두 번(처음 = 저장본 없이 계산, 다음 = 저장본). build를 주면 두 번 다 그 판이 답해야 함.
// 오류는 tries번까지 다시, 옛 판이 답하는 것은 구글이 아직 바꾸는 중이라 4분까지 기다림(2026-12-22 주식은 53초로도 모자라 멀쩡한 새 판을 되돌렸음).
// 시험(G)에서는 시계 대신 기다린 횟수로 셈 → 컴퓨터가 느려도 결과가 같음(2026-12-22 시험만 4초로 재다가 느린 점검 서버에서 한 번 실패) ----------
async function ask(t, url) {
  const t0 = Date.now(), r = await fetch(url + (t.get || ''), t.call ? { method: 'POST', body: JSON.stringify({ k: E[t.key], fn: t.call, args: [], b: 1 }) } : {}), s = await r.text(), ms = Date.now() - t0;
  let j = {}; try { j = JSON.parse(s); } catch (e) { if (t.call) throw new Error('답을 못 읽음(HTTP ' + r.status + ')'); }
  if (t.call) { if (!j.ok) throw new Error(String(j.err || '?').slice(0, 200)); }
  else { let ok = false; try { ok = t.want(s); } catch (e) { } if (!ok) throw new Error('답이 이상함(HTTP ' + r.status + ')'); }
  return { ms, inner: j.ms, kb: Math.round(s.length / 1024), b: j.b, once: j.v && j.v.once };
}
// 올린 웹 앱을 두 번 불러 새 판이 답하는지 봄. 아직 옛 판이면 기다렸다 다시
async function live(t, url, build, tries) {
  const t0 = Date.now(); let n = 0, late = 0;
  for (;;) {
    try {
      const r = []; while (r.length < 2) { const a = await ask(t, url); if (build && a.b !== build) throw Object.assign(new Error('아직 옛 판이 답함'), { late: true }); r.push(a); }
      return { text: r.map(x => x.ms + 'ms' + (x.inner === undefined ? '' : '(서버 ' + x.inner + ')')).join(' → ') + ' · ' + r[1].kb + 'KB', once: r[0].once, sec: Math.round((Date.now() - t0) / 1000) };
    } catch (e) { if (e.late ? (G ? ++late * WAIT : Date.now() - t0) > LATE : ++n >= tries) { e.live = true; throw e; } await sleep(WAIT); }
  }
}

// 앞 판과 새 판의 답 견주기: same의 읽기를 한꺼번에 불러 둔 답 → 다른 칸의 길과 개수. 값은 안 찍고, 코드가 정한 영문 이름이 아닌 칸(사람이 지은 이름·날짜)은 *로. 늘 달라지는 판 번호·만든 시각은 뺌
const answers = (t, url) => Promise.all((t.same || []).map(async c => {
  try {
    const r = await call(url + (t.call ? '' : c), t.call ? { method: 'POST', body: JSON.stringify({ k: E[t.key], fn: c[0], args: c.slice(1) }) } : {}), j = JSON.parse(await r.text());
    return !t.call ? j : !j.ok ? null : typeof j.v === 'string' && /^[[{]/.test(j.v) ? JSON.parse(j.v) : j.v;
  } catch (e) { return null; }
}));
// 답 둘에서 다른 칸의 자리마다 몇 번 다른지 셈(판 번호·만든 시각은 뺌)
function differ(a, b, p, out) {
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) { out[p] = (out[p] || 0) + 1; return out; }
  new Set(Object.keys(a).concat(Object.keys(b))).forEach(k => { if (!/^(build|tdbuild|b|made|sg|fresh)$/.test(k)) differ(a[k], b[k], p + (Array.isArray(a) ? '[]' : '.' + (/^[a-z]\w{0,15}$/i.test(k) ? k : '*')), out); });
  return out;
}
// 앞 판의 답과 새 판의 답을 함수마다 견줘 한 줄씩
const compare = (t, was, now) => (t.same || []).map((c, i) => {
  const nm = t.call ? c[0] : c || '(기본)', d = was[i] && now[i] ? differ(was[i], now[i], '', {}) : null, L = d && Object.keys(d);
  return nm + (!d ? ' 못 견줌(' + (was[i] ? '새 판' : '앞 판') + '이 답을 안 줌)' : !L.length ? ' 같음' : ' 다름(' + L.slice(0, 12).map(k => k + (d[k] > 1 ? ' ×' + d[k] : '')).join(', ') + (L.length > 12 ? ' 외 ' + (L.length - 12) + '가지' : '') + ')');
}).join(' · ');

// 그 서버의 지금 상태: 편집기 코드(files) · 웹 앱이 쓰는 버전(ver, 만든 말 about) · 배포 뒤 편집기에서 손으로 고친 것(hand, 없으면 '')
const HAND = ['편집기에서 만든 파일', '편집기에서 고친 파일', '편집기에서 지운 파일'], PULL = 'Actions에서 mode=pull로 저장소에 가져오거나, 버려도 되면 mode=deploy로 다시';
async function open(nm, t) {
  const id = t.clasp ? JSON.parse(fs.readFileSync(path.join(ROOT, '.clasp.json'), 'utf8')).scriptId : E[t.id], dep = E[t.dep], say = sayOf(nm); if (!id) throw new Error(t.clasp ? '.clasp.json에 scriptId가 없어요.' : 'Secrets ' + t.id + '가 없어요.');
  const at = n => api('GET', id + '/content' + (n ? '?versionNumber=' + n : '')).then(r => r.files), [files, d0] = await Promise.all([at(), dep && api('GET', id + '/deployments/' + dep)]), c = (d0 && d0.deploymentConfig) || {}, ver = c.versionNumber;
  const stamp = new Date().toISOString().slice(0, 16) + 'Z ' + (E.GITHUB_SHA || '').slice(0, 7);
  return {
    id, dep, say, at, files, ver, about: String(c.description || '').slice(0, 60), hand: ver ? changes(await at(ver), files, HAND) : '',
    url: WEB + dep + '/exec', stamp, manifest: (files.find(f => f.name === 'appsscript') || {}).source,
    put: L => api('PUT', id + '/content', { files: L.map(f => ({ name: f.name, type: f.type, source: f.source })) }), save: d => api('POST', id + '/versions', { description: d }).then(r => r.versionNumber),
    point: (n, d) => api('PUT', id + '/deployments/' + dep, { deploymentConfig: { scriptId: id, versionNumber: n, manifestFileName: 'appsscript', description: d } }),
    // 버전 n을 확인용 주소에 잠깐 걸고 fn(그 주소) → 끝나면 그 배포만 지움(쓰던 주소·버전은 안 건드림). 못 만들면(배포 20개 한도 등) 알리고 넘어감
    trial: async (n, fn) => {
      let d; try { d = await api('POST', id + '/deployments', { versionNumber: n, manifestFileName: 'appsscript', description: '확인용(곧 지움) ' + stamp }); } catch (e) { return say('⚠ 확인용 주소를 못 만듦: ' + e.message); }
      try { return await fn(WEB + d.deploymentId + '/exec'); } finally { await api('DELETE', id + '/deployments/' + d.deploymentId).catch(e => say('⚠ 확인용 배포를 못 지움(편집기 → 배포 관리에서 지워 주세요): ' + e.message)); }
    }
  };
}
// 웹 앱이 없는 서버(업무일지): 편집기에 올리고, 다시 읽어 저장소와 같은지 봄
async function upload(t, { say, files: old, at, stamp, put, save }, nw) {
  const W = ['새로', '바뀜', '없앰'], what = changes(old, nw.files, W); if (!what) return say('✔ 편집기가 이미 저장소와 같음(올릴 것 없음)');
  if (E.BEFORE) { const was = past(t), hand = was && changes(was, old, HAND); if (!was) throw new Error('앞 커밋을 못 받아 편집기에서 고친 것이 있는지 모름 → 멈춤. Actions에서 mode=check로 보고 mode=deploy로 다시'); if (hand) throw new Error('편집기에서 고친 것이 있어 멈춤(그대로 올리면 사라짐): ' + hand + ' — ' + PULL); }
  else say('덮기 전 편집기 코드를 버전 ' + await save('덮기 전 보관 ' + stamp) + '로 남겨 둠');
  say('파일 ' + nw.files.length + '개 · ' + what); await put(nw.files);
  const d = changes(nw.files, await at(), W); if (d) { await put(old); throw new Error('올린 코드가 저장소와 달라 받아 둔 코드로 되돌림: ' + d); }
  say('✔ 편집기에 올림(시트 메뉴가 바로 이 코드를 씀)');
}
async function deploy(nm, t) {
  const now = await open(nm, t), { dep, say, files: old, ver: v0, hand, url, stamp, manifest, put, save, point, trial } = now, nw = local(t, manifest); if (!t.dep) return upload(t, now, nw);
  if (hand && E.BEFORE) throw new Error('편집기에서 고친 것이 있어 멈춤(그대로 올리면 사라짐): ' + hand + ' — ' + PULL);
  if (hand) say('⚠ 편집기에서 고친 것을 덮음(버전 ' + await save('편집기에서 고친 것 보관 ' + stamp) + '로 남겨 둠): ' + hand);
  say('파일 ' + nw.files.length + '개 · ' + (changes(old, nw.files, ['새로', '바뀜', '없앰']) || '편집기와 같음'));
  const s0 = services(old), s1 = [...services(nw.files)].filter(x => !s0.has(x)); if (s1.length) say('⚠ 새로 쓰는 서비스 ' + s1.join('·') + ' — 확인이 안 되면 편집기에서 아무 함수나 한 번 돌려 권한을 허용해야 해요');
  if (!dep) { await put(nw.files); say(t.dep + '가 아직 없어 올리기만 함(첫 웹 앱 배포는 편집기에서)'); return; }
  let before = '', moved = false; try { before = (await live(t, url, '', 2)).text; say('앞 판(버전 ' + v0 + '): ' + before); } catch (e) { say('⚠ 앞 판부터 확인이 안 됨: ' + e.message); }
  try {
    await put(nw.files);
    const v = await save('auto ' + stamp);
    if (before) await trial(v, async u => { say('확인용 주소에서 새 판: ' + (await live(t, u, nw.build, 6)).text); if (t.same) say('앞 판과 답(실제 자료): ' + compare(t, await answers(t, url), await answers(t, u))); });
    moved = true; await point(v, 'auto ' + stamp);
    const r = await live(t, url, nw.build, 8); say('✔ 새 판이 답함(버전 ' + (v0 ? v0 + ' → ' : '') + v + (nw.build ? ', 판 ' + nw.build : '') + ', 바뀌는 데 ' + r.sec + '초): ' + r.text + (r.once ? ' · 안 끝난 한 번만 정리: ' + (r.once.join(' ') || '없음') : ''));
  } catch (e) {
    e.said = true; say('✖ 배포 실패: ' + e.message);
    if (!before && e.live) { say('앞 판도 확인이 안 됐던 것이라 되돌리지 않음 — 웹 앱 배포·키(Secrets)를 확인하세요.'); throw e; }
    await put(old); if (!moved) { say('↩ 받아 둔 코드로 되돌림(쓰던 주소는 아직 안 바꿔서 버전 ' + v0 + ' 그대로)'); throw e; }
    if (v0) await point(v0, '되돌림 ' + stamp);   // 자동 실행·시트 메뉴는 편집기 코드로, 웹 앱은 버전으로 돌므로 둘 다
    say('↩ 받아 둔 코드와 버전 ' + v0 + '로 되돌림' + (before ? ': ' + await live(t, url, '', 5).then(r => '앞 판이 다시 답함 ' + r.text, x => '⚠ 되돌린 뒤에도 답이 없음 ' + x.message) : ''));
    throw e;
  }
}
async function back(nm, t, n) {   // 적어 둔 버전으로: 편집기 코드(자동 실행·시트 메뉴가 씀)와 웹 앱을 함께. 지금 코드는 버전으로 남아 있음
  if (!(n > 0)) throw new Error('되돌릴 버전을 적어 주세요. 예: ' + nm + '=12');
  const { say, dep, ver, hand, at, url, stamp, put, save, point } = await open(nm, t), files = await at(n); if (hand) say('편집기에서 고친 것은 버전 ' + await save('편집기에서 고친 것 보관 ' + stamp) + '로 남겨 둠: ' + hand);
  if (!dep) { const v = await save('되돌리기 전 보관 ' + stamp); await put(files); return say('↩ 편집기 코드를 버전 ' + n + '로 되돌림(그 전 코드는 버전 ' + v + ')'); }
  await put(files); await point(n, '되돌림 ' + stamp); say('↩ 버전 ' + ver + ' → ' + n + '로 되돌림: ' + (await live(t, url, '', 8)).text);
}
async function diff(nm, t, n) {   // 적어 둔 버전과 지금 웹 앱의 답 견주기(읽기만): 배포한 뒤에도 전과 같은지 다시 볼 때
  if (!(n > 0)) throw new Error('견줄 버전을 적어 주세요. 예: ' + nm + '=12');
  const { say, dep, ver, url, trial } = await open(nm, t); if (!dep) throw new Error('웹 앱이 없는 서버라 견줄 답이 없어요.');
  if (!await trial(n, async u => { await live(t, u, '', 6); say('버전 ' + n + '과 지금(버전 ' + ver + ')의 답(실제 자료): ' + compare(t, await answers(t, u), await answers(t, url))); return true; })) throw new Error('견주지 못했어요.');
}
async function check(nm, t, pull) {
  const { say, files: old, ver, about, hand, manifest } = await open(nm, t), first = pull && !here(t), nw = first ? { files: [] } : local(t, manifest), W = ['편집기에만', '다름', '저장소에만'];
  say(!t.dep ? '웹 앱 없음(시트 메뉴가 편집기 코드를 바로 씀)' : '지금 배포된 버전 ' + (ver || '없음') + (about ? '(' + about + ')' : '') + ' · ' + (hand ? '⚠ 그 뒤 편집기에서 고침 — ' + hand : '편집기 = 그 버전'));
  say('편집기 파일 ' + old.length + '개 · ' + (changes(nw.files, old, W) || '저장소와 모두 같음')); if (!pull) return;
  if (first) fs.mkdirSync(path.join(ROOT, t.dir), { recursive: true });
  old.forEach(f => {
    const x = f.name + (EXT[f.type] || ''), mine = nw.files.find(z => z.name === f.name); if ((f.type === 'JSON' && !first && !fs.existsSync(path.join(ROOT, t.dir, x))) || (mine && !changes([mine], [f], W))) return;   // 설정 파일은 저장소에 있을 때만
    if (!first && fs.existsSync(path.join(ROOT, libOf(t), x))) return say('⚠ 공통 파일 ' + x + '은 안 가져옴 — household-ledger/' + libOf(t) + '에서 고치세요');
    if (f.type === 'HTML' && t.html) return say('⚠ ' + x + '은 공통 화면 코드를 넣어 만든 것이라 안 가져옴');
    fs.writeFileSync(path.join(ROOT, t.dir, x), f.source.replace(BUILD_RE, '$1dev$2').replace(/\r?\n/g, mine && /\r\n/.test(mine.source) ? '\r\n' : '\n')); say('가져옴 ' + x);
  });
}
// 폴더가 이미 저장소에 있는 서버들(아직 가져오지 않은 시트 코드는 이름을 적어야만 다룸)
const here = t => fs.existsSync(path.join(ROOT, t.dir)), made = all => Object.keys(all).filter(k => here(all[k]));
// 앞 커밋(BEFORE)부터 바뀐 파일 → 배포할 서버. 앞 커밋을 못 받으면 전부
function touched(all) {
  const b = prev(); if (!b) return made(all); const L = String(git('diff', '--name-only', b, 'HEAD')).split('\n').filter(Boolean);
  return made(all).filter(k => L.some(f => f.startsWith(all[k].dir + '/') || f.startsWith(libOf(all[k]) + '/') || (all[k].also && all[k].also.test(f))));
}
const servers = () => TARGETS[(E.GITHUB_REPOSITORY || path.basename(ROOT)).split('/').pop().toLowerCase()];   // 이 저장소의 서버들
module.exports = { all: servers, open, local, sleep };   // bench.js가 씀
if (require.main === module) (async () => {
  const [mode, ...only] = process.argv.slice(2), all = servers();
  if (!all || !['deploy', 'check', 'pull', 'back', 'diff', 'bench'].includes(mode) || (/^(back|diff|bench)$/.test(mode) && !only.length)) { console.error('사용법: node tools/deploy/gas.js <deploy|check|pull> [' + Object.keys(all || {}).join('|') + '] 또는 <back|diff> 서버=버전 또는 bench 시트=<ID> 서버[=버전]…'); process.exit(2); }
  if (mode === 'bench') { if (!fs.existsSync(path.join(__dirname, 'bench.js'))) throw new Error('이 저장소에는 속도 재기(bench.js)가 없어요.'); await login(); return require('./bench.js')(only); }
  const names = only.length ? only : mode === 'deploy' ? touched(all) : made(all); if (!names.length) return console.log('바뀐 서버 없음');
  await login();
  await Promise.all(names.map(async x => {   // 서버끼리는 서로 안 기다림
    const [nm, n] = x.split('=');
    try { if (!all[nm]) throw new Error('없는 서버'); await (mode === 'deploy' ? deploy(nm, all[nm]) : mode === 'back' ? back(nm, all[nm], +n) : mode === 'diff' ? diff(nm, all[nm], +n) : check(nm, all[nm], mode === 'pull')); }
    catch (e) { process.exitCode = 1; if (!e.said) sayOf(nm)('✖ ' + e.message); }
  }));
})().catch(e => { console.error('✖ ' + e.message); process.exit(1); });
