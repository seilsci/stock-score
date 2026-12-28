#!/usr/bin/env node
// Apps Script(.gs) 점검 — 파일을 역할별로 나누고 공통 파일(apps-common/)을 같이 쓸 때 생기는 실수를 올리기 전에 잡음
// 언제 썼나: 2026-12-22 사용자 "업무일지의 utils.gs와 precheck.gs parser.gs같은 공통 함수로 묶는 작업을 다른 저장소에 … 전체적으로 적용". Apps Script는 파일이 모두 한 이름 공간이라
//           같은 이름이 두 파일에 있으면 조용히 하나가 사라지고, 없는 이름을 불러도 그 함수를 쓸 때까지 모름 → 배포 전에 여기서 막음
// 쓰는 법: node tools/test/gs_check.js [폴더 …]   (안 주면 이 저장소의 apps-*·sheet-* 폴더 전부, 없으면 맨 위 폴더(업무일지). 공통 폴더 apps-common/(시트 코드는 sheet-common/)은 서버마다 같이 넣어 봄)
// 보는 것: ① 문법 ② 같은 이름이 두 번 ③ 맨 위 변수가 다른 파일 이름을 씀(파일이 읽히는 순서에 따라 깨짐) ④ 어디에도 없는 함수·변수 ⑤ api_() 목록 ⑥ 안 쓰는 함수·변수 ⑦ 머리말 FILE 이름 ⑧ 문서 잠금 ⑨ 시트를 두 번 읽는데 까닭이 안 적힌 함수
// 통과 기준: '문제 0', 종료 코드 0. 고치면 push 전 훅(.claude/hooks/precheck.js)이 저절로 돌림
// 이 파일은 공통(원본 household-ledger, 나머지는 tools/dev/common_sync.py --apply가 복사) — 다른 저장소에서는 고치지 않음
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..', '..'), isCommon = d => /-common$/.test(path.basename(d)), commonOf = d => path.join(path.dirname(d), /^sheet-/.test(path.basename(d)) ? 'sheet-common' : 'apps-common');
const KEY = new Set('break case catch continue debugger default delete do else false finally for function if in instanceof new null return switch this throw true try typeof var void while with let const class extends super of async await yield static get set arguments undefined'.split(' '));
const GAS = new Set('SpreadsheetApp Sheets PropertiesService CacheService LockService ScriptApp Utilities Session Logger UrlFetchApp HtmlService ContentService MailApp GmailApp DriveApp CalendarApp XmlService Browser console'.split(' '));
const JS = new Set(Object.getOwnPropertyNames(globalThis).concat(vm.runInNewContext('Object.getOwnPropertyNames(globalThis)')));
// Apps Script가 이름으로 부르는 함수(코드에 이름이 한 번만 나와도 됨)
const ENTRY = new Set(['doGet', 'doPost', 'onOpen', 'onEdit', 'onInstall', 'api_']);

// 글자·주석·정규식을 뺀 낱말 목록 [{t: 낱말|기호(글자·정규식은 '""', 수는 '0'), line, at: 코드에서의 자리}]
function words(src) {
  const out = []; let i = 0, line = 1, prev = '';
  const push = (t, at) => { out.push({ t, line, at }); prev = t; };
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && d === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2), s = src.slice(i, e < 0 ? src.length : e + 2); line += s.split('\n').length - 1; i += s.length; continue; }
    if (c === '"' || c === "'" || c === '`') { let j = i + 1; while (j < src.length && src[j] !== c) { if (src[j] === '\\') j++; if (src[j] === '\n') line++; j++; } push('""', i); i = j + 1; continue; }
    if (c === '/' && (!/^([\w$]+|\)|\]|"")$/.test(prev) || /^(return|typeof|case|in|of)$/.test(prev))) {   // 앞이 값이 아니면 나누기가 아니라 정규식
      let j = i + 1, cls = false; while (j < src.length && (src[j] !== '/' || cls)) { if (src[j] === '\\') j++; else if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j++; }
      j++; while (/[a-z]/.test(src[j] || '')) j++; push('""', i); i = j; continue;
    }
    const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(i, i + 80)); if (m) { push(m[0], i); i += m[0].length; continue; }
    const n = /^(0x[\da-f]+|\d+\.?\d*(e[+-]?\d+)?|\.\d+)/i.exec(src.slice(i, i + 40)); if (n) { push('0', i); i += n[0].length; continue; }
    push(c, i); i++;
  }
  return out;
}
// 파일 안에서 정한 이름(var·함수 이름·받는 값·catch) — 자리(함수 안·밖)는 가르지 않음
function locals(w) {
  const s = new Set();
  for (let i = 0; i < w.length; i++) {
    const t = w[i].t;
    if (t === 'var' || t === 'let' || t === 'const') {
      for (let j = i + 1, d = 0, want = true; j < w.length; j++) {
        const x = w[j].t; if (d === 0 && (x === ';' || x === 'in' || x === 'of' || x === ')' || x === '}')) break;
        if (want && /^[A-Za-z_$]/.test(x)) { s.add(x); want = false; }
        else if (want && d === 0 && (x === '[' || x === '{')) {   // var [a, b] = …, var {a, b} = …
          for (let k = 1; k > 0 && ++j < w.length;) { const y = w[j].t; if ('([{'.includes(y)) k++; else if (')]}'.includes(y)) k--; else if (/^[A-Za-z_$]/.test(y)) s.add(y); }
          want = false; continue;
        }
        if ('([{'.includes(x)) d++; else if (')]}'.includes(x)) d--; else if (d === 0 && x === ',') want = true;
      }
    } else if (t === 'function') {
      let j = i + 1; if (w[j].t !== '(') { s.add(w[j].t); j++; }
      for (j++; w[j] && w[j].t !== ')'; j++) if (/^[A-Za-z_$]/.test(w[j].t)) s.add(w[j].t);
    } else if (t === 'catch' && w[i + 1].t === '(') s.add(w[i + 2].t);
    else if (t === '=' && w[i + 1] && w[i + 1].t === '>') {   // 화살표 함수
      if (w[i - 1].t !== ')') s.add(w[i - 1].t); else for (let j = i - 2; j >= 0 && w[j].t !== '('; j--) if (/^[A-Za-z_$]/.test(w[j].t)) s.add(w[j].t);
    }
  }
  return s;
}
const service = name => new Proxy(function () {}, { get: () => { throw new Error('맨 위에서 ' + name + '을(를) 부름'); } });
function check(dir) {
  const bad = [], list = d => fs.existsSync(d) ? fs.readdirSync(d).filter(f => f.endsWith('.gs')).sort().map(f => path.join(d, f)) : [];
  const own = list(dir), common = isCommon(dir) ? [] : list(commonOf(dir)).filter(() => own.length > 1);   // 파일이 하나뿐인 서버(디코더)는 공통 파일을 안 씀
  const F = common.concat(own).map(p => ({ p, n: path.relative(ROOT, p), src: fs.readFileSync(p, 'utf8'), common: common.includes(p) })), where = {};
  if (!own.length) bad.push('볼 .gs 파일이 없음(폴더 이름이 바뀌었거나 비었음)');   // 아무것도 안 보고 통과하지 않게
  const names = new Set(), P = (f, msg) => bad.push(f.n + (msg.line ? ':' + msg.line : '') + '  ' + (msg.t || msg));
  F.forEach(f => {
    let sc; try { sc = new vm.Script(f.src, { filename: f.p }); } catch (e) { P(f, '문법 오류: ' + e.message + ((e.stack || '').match(/:(\d+)\n/) ? ' (' + RegExp.$1 + '행)' : '')); f.skip = true; return; }
    const box = {}; GAS.forEach(g => { box[g] = service(g); }); vm.createContext(box); const had = new Set(Object.getOwnPropertyNames(box));
    let err = null; try { sc.runInContext(box); } catch (e) { err = e; }
    f.top = Object.getOwnPropertyNames(box).filter(k => !had.has(k)); f.top.forEach(k => { names.add(k); (where[k] = where[k] || []).push(f.n); });
    if (err) P(f, '맨 위 변수가 다른 파일 이름을 씀(읽히는 순서에 따라 깨짐): ' + err.message);
    const cnt = {}; (f.src.match(/^function\s+[\w$]+/gm) || []).forEach(x => { const k = x.split(/\s+/)[1]; cnt[k] = (cnt[k] || 0) + 1; }); for (const k in cnt) if (cnt[k] > 1) P(f, '같은 함수가 한 파일에 ' + cnt[k] + '번: ' + k);
    const h = f.src.match(/^\/\/ FILE\s*:\s*(\S+)/m) || f.src.match(/^\/\*\*?\s*\*?\s*([\w-]+\.gs)\b/); if (own.length > 1 && (!h || h[1] !== path.basename(f.p))) P(f, '머리말 FILE이 파일 이름과 다름: ' + (h ? h[1] : '없음'));
  });
  for (const k in where) if (where[k].length > 1) bad.push('같은 이름이 여러 파일에(나중 것이 조용히 덮음): ' + k + ' — ' + where[k].join(', '));
  F.filter(f => !f.skip).forEach(f => {
    const w = words(f.src), L = locals(w), seen = new Set(); f.w = w;
    const dl = w.find(x => x.t === 'getDocumentLock'); if (dl) P(f, { line: dl.line, t: '문서 잠금(getDocumentLock)은 부르는 곳에 따라 비어 있을 수 있고, 공통의 스크립트 잠금과 서로를 못 막음 → 공통 withLock_·tryLock_' });
    w.forEach((x, i) => {
      const t = x.t; if (!/^[A-Za-z_$]/.test(t) || KEY.has(t) || L.has(t) || names.has(t) || GAS.has(t) || JS.has(t) || seen.has(t)) return;
      const a = w[i - 1] ? w[i - 1].t : '', b = w[i + 1] ? w[i + 1].t : ''; if (a === '.' || (b === ':' && (a === '{' || a === ','))) return;
      if (i > 1 && a === 'typeof') { seen.add(t); return; }   // 있는지 물어보고 쓰는 선택 함수(wGrown_ 등)
      seen.add(t); P(f, { line: x.line, t: '어디에도 없는 이름: ' + t });
    });
    // 요청 하나에 읽기 1번이 바탕 → 더 읽는 함수(snapMore_를 부르거나, return이 아닌 모아 읽기가 두 번)에는 '까닭'을 적음(함수 안이나 바로 위 주석)
    const part = f.src.split(/^(?=function\s)/m), tail = /(?:(?:^|\n)\/\/.*)+\n?$/;
    part.forEach((s, i) => {
      const k = /^function\s+(\w+)/.exec(s), own = s.replace(tail, ''), code = own.replace(/\/\/.*/g, ''), n = (code.match(/\bsnapMore_\(/g) || []).length * 2 + (code.match(/(?<!return )\b(?:snapRead_|tabRead_)\(/g) || []).length;
      if (k && n > 1 && !/까닭/.test(own + (tail.exec(part[i - 1] || '') || ''))) P(f, { line: part.slice(0, i).join('').split('\n').length, t: '시트를 두 번 읽는데 까닭이 없음: ' + k[1] + ' — 한 번에 읽게(snapRead_에 열쇠를 모아) 고치거나, 꼭 필요하면 그 자리에 "두 번 읽는 까닭: …"' });
    });
  });
  // 안 쓰는 이름: 서버 전체에서 낱말로 한 번(정의한 곳)만 나옴. 글자 속 이름(메뉴·트리거)도 쓰는 것으로 봄. 공통 파일은 다른 서버가 쓸 수 있어 뺌
  const all = {}; F.forEach(f => (f.src.replace(/^\s*\/\/.*$/gm, '').match(/[A-Za-z_$][\w$]*/g) || []).forEach(k => { all[k] = (all[k] || 0) + 1; }));
  const html = own.length ? fs.readdirSync(dir).filter(x => x.endsWith('.html')).map(x => fs.readFileSync(path.join(dir, x), 'utf8')).join('\n') : '';
  F.filter(f => !f.common && f.top && !isCommon(dir)).forEach(f => f.top.forEach(k => { if (all[k] === 1 && !ENTRY.has(k) && !new RegExp('\\b' + k.replace(/\$/g, '\\$') + '\\b').test(html) && !new RegExp('^function ' + k + '\\b.*편집기', 'm').test(f.src) && !editorOnly(f.src, k)) P(f, '안 쓰는 이름: ' + k); }));
  if (names.has('api_') && !bad.length) {
    const box = {}; GAS.forEach(g => { box[g] = {}; }); vm.createContext(box); F.forEach(f => vm.runInContext(f.src, box));
    try { const A = box.api_(); for (const k in A) if (typeof A[k] !== 'function') bad.push('api_() 목록에 함수가 아닌 것: ' + k); } catch (e) { bad.push('api_() 목록에 없는 함수: ' + e.message); }
  }
  return { bad, n: F.length, names: names.size };
}
function editorOnly(src, k) { const i = src.search(new RegExp('^function ' + k + '\\b', 'm')), L = src.slice(0, i).split('\n').slice(-4).join('\n'); return i >= 0 && /편집기에서/.test(L); }   // 바로 위 주석에 '편집기에서 …'라고 적은 손으로 돌리는 함수
module.exports = { check, words };
if (require.main === module) {
  const a = process.argv.slice(2), dirs = a.length ? a.map(x => path.resolve(x)) : fs.readdirSync(ROOT).filter(d => /^(apps|sheet)-/.test(d) && !isCommon(d) && fs.statSync(path.join(ROOT, d)).isDirectory()).map(d => path.join(ROOT, d));
  if (!dirs.length) dirs.push(ROOT);
  let n = 0;
  dirs.forEach(d => { const r = check(d); n += r.bad.length; console.log((r.bad.length ? '✖ ' : '✔ ') + path.relative(ROOT, d) + ': 파일 ' + r.n + '개(공통 포함), 이름 ' + r.names + '개, 문제 ' + r.bad.length); r.bad.forEach(x => console.log('   ' + x)); });
  process.exit(n ? 1 : 0);
}
