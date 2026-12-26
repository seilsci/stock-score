// 자바스크립트 이름 보기: 스크립트 하나(또는 한 화면·한 폴더의 스크립트 여럿)에서 이름을 어디서 정하고 어디서 쓰는지 모아
//   ① 같은 이름 두 번 ② 어디에도 없는 이름 ③ 안 쓰는 이름을 찾음. filecheck.js가 부름(혼자 돌리지 않음). 10곳 같은 파일(원본 household-ledger, common_sync.py가 복사)
// 파서는 노드에 들어 있는 acorn(node --expose-internals로 켜면 나옴). 없는 노드면 parse가 null이고, 부르는 쪽이 문법만 봄
let acorn = null; try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); } catch (e) { }
const parse = acorn && ((code, module, notes) => acorn.parse(code, { onComment: notes, ecmaVersion: 'latest', sourceType: module ? 'module' : 'script', allowReturnOutsideFunction: true, allowHashBang: true, allowAwaitOutsideFunction: true }));

// 화면 코드가 쓰는 브라우저 이름 가운데 노드에 없는 것. name·status·event·length·top·open·close·find·stop·print처럼 변수로도 흔히 쓰는 이름은 일부러 뺌(지운 변수를 그대로 쓴 것을 못 잡게 됨 → window.open처럼 씀)
const WEB = 'window self document location history navigator screen localStorage sessionStorage indexedDB customElements visualViewport alert confirm prompt getComputedStyle getSelection matchMedia requestAnimationFrame cancelAnimationFrame requestIdleCallback cancelIdleCallback addEventListener removeEventListener dispatchEvent postMessage scrollTo scrollBy scrollX scrollY pageXOffset pageYOffset innerWidth innerHeight outerWidth outerHeight devicePixelRatio Node Element HTMLElement HTMLInputElement HTMLImageElement Image Audio Option NodeList NodeFilter Range Text Document DocumentFragment DOMParser XMLSerializer DOMRect CSS CSSStyleSheet FileReader FileList XMLHttpRequest MutationObserver IntersectionObserver ResizeObserver ClipboardItem DataTransfer MouseEvent KeyboardEvent PointerEvent TouchEvent WheelEvent InputEvent FocusEvent PageTransitionEvent Path2D OffscreenCanvas ImageData createImageBitmap Notification Worker IDBKeyRange google'.split(' ');
const ALWAYS = new Set([...Object.getOwnPropertyNames(globalThis), ...WEB, 'arguments']), MODULE = ['module', 'exports', 'require', '__dirname', '__filename'];
const IN_PAGE = new Set(['evaluate', 'evaluateHandle', 'evaluateAll', '$eval', '$$eval', 'waitForFunction', 'addInitScript', 'wait']);   // 시험 도구가 '화면 안에서' 돌리라고 함수를 넘기는 곳(wait는 page.js 것): 화면의 이름을 쓰므로 ②에서 뺌
const isFn = n => !!n && /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);

class Names {
  constructor() { this.top = this.scope(null, true); this.uses = []; this.twice = []; this.known = new Set(); this.sent = new Set(); this.later = []; this.texts = []; this.own = []; }
  // ── 모으기 ──  file = {name, code, line(첫 줄 번호), node(노드 도구인지)}. how: 'module' = 모듈, 'on' = onclick="…" 같은 글
  add(file, how) {
    const tree = parse(how === 'on' ? '(function(event){' + file.code + '\n})' : file.code, how === 'module'); if (how === 'on') file.cut = 18;
    this.file = file; if (file.node) MODULE.forEach(k => this.known.add(k));
    for (const m of file.code.matchAll(/\/\*\s*global ([\w$, ]+)\*\//g)) m[1].split(/[\s,]+/).forEach(k => this.known.add(k));   // 화면 안에서 도는 함수가 쓰는 화면의 이름: /* global D, openAcc */
    this.list(tree.body, how === 'module' ? this.scope(this.top, true) : this.top);
  }
  scope(up, fn) { return { up, fn, names: new Map() }; }   // fn = 함수(또는 맨 바깥)의 자리: var는 여기까지 올라감
  at(n) { return { file: this.file, pos: n.start }; }
  // 이름 하나를 정함. kind: fn 함수 · var · for(for문의 var) · let(let·const·class) · arg 받는 값
  put(s, n, kind, val) {
    const flat = s.fn; if (kind === 'var' || kind === 'for') while (!s.fn) s = s.up;
    const it = { name: n.name, kind, at: this.at(n), val, flat, s, n: 0 }, old = s.names.get(n.name); if (!old) { s.names.set(n.name, Object.assign(it, { more: [] })); return; }
    old.more.push(it);
    if (kind === 'fn' || (old.kind === 'fn' && val)) this.twice.push([it, '같은 이름이 두 번(나중 것이 조용히 덮음)', old]);
    else if (old.at.file !== it.at.file && (kind === 'let' || old.kind === 'let')) this.twice.push([it, '같은 이름이 두 스크립트에(let·const라 둘째 스크립트가 통째로 안 돎)', old]);
  }
  // 받는 꼴: 이름, {나눠 받기}, [나눠 받기], 기본값
  bind(p, s, kind, val) {
    if (!p) return;
    if (p.type === 'Identifier') this.put(s, p, kind, val);
    else if (p.type === 'AssignmentPattern') { this.bind(p.left, s, kind, val); this.see(p.right, s); }
    else if (p.type === 'RestElement') this.bind(p.argument, s, kind, val);
    else if (p.type === 'ArrayPattern') p.elements.forEach(q => this.bind(q, s, kind, val));
    else if (p.type === 'ObjectPattern') p.properties.forEach(q => { if (q.computed) this.see(q.key, s); this.bind(q.type === 'RestElement' ? q : q.value, s, kind, val); });
    else this.see(p, s);
  }
  list(L, s) { L.forEach(n => { if (n.type === 'FunctionDeclaration') this.put(s, n.id, 'fn', n); }); L.forEach(n => isFn(n) ? this.func(n, s) : this.see(n, s)); }   // 함수 정의가 먼저(위에서 불러도 됨)
  func(n, s) {
    const t = this.scope(s, true); if (n.type === 'FunctionExpression' && n.id) this.self(n, t);
    this.own.push(n); n.params.forEach(p => this.bind(p, t, 'arg', true)); if (n.body.type === 'BlockStatement') this.list(n.body.body, t); else this.see(n.body, t); this.own.pop();
  }
  self(n, s) { s.names.set(n.id.name, { name: n.id.name, kind: 'self', at: this.at(n), s, n: 1, more: [] }); }   // 이름 붙인 함수식·클래스식: 안에서만 자기 이름을 씀
  use(n, s, set) { this.uses.push({ name: n.name, at: this.at(n), s, set, own: this.own.slice() }); }
  see(n, s) {
    if (!n) return; if (Array.isArray(n)) { n.forEach(x => this.see(x, s)); return; }
    if (isFn(n)) { if (n.type === 'FunctionDeclaration') this.put(s, n.id, 'fn', n); this.func(n, s); return; }
    const t = SEE[n.type]; if (t && t.call(this, n, s) !== true) return;
    for (const k in n) { const v = n[k]; if (v && typeof v === 'object' && (v.type || Array.isArray(v))) this.see(v, s); }
  }
  // ── 잇기 ──  쓰는 곳마다 정한 곳을 찾아 [[자리, 말, 앞선 자리?], …]
  problems() {
    const find = (name, s) => { let it; while (s && !(it = s.names.get(name))) s = s.up; return it; }, lost = new Map(), out = [];
    this.later.forEach(([name, s]) => { const it = find(name, s); if (it) this.sent.add(it.val); });   // 이름으로 넘긴 것(p.evaluate(play))
    this.uses.forEach(u => {
      const it = find(u.name, u.s);
      if (!it) { if (!ALWAYS.has(u.name) && !this.known.has(u.name) && !u.own.some(f => this.sent.has(f)) && !lost.has(u.name)) lost.set(u.name, u); return; }
      if (!u.set && !u.own.includes(it.val)) it.n++;   // 값만 넣는 것과 그 함수가 자기를 부르는 것은 쓰임으로 안 셈
      for (let t = u.s; t !== it.s; t = t.up) if (t.fn) it.deep = true;   // 안쪽 함수가 씀
    });
    this.twice.forEach(([it, say, old]) => out.push([it.at, say + ': ' + it.name, old.at]));
    this.each(it => {   // 안쪽 함수도 쓰는 변수인데 같은 자리(함수)에서 var로 값을 두 번 넣음. 하나라도 함수 맨 바깥에 있을 때만(for문·블록 안에서 잠깐씩 쓰는 것은 뺌)
      const v = [it, ...it.more].filter(x => x.kind === 'var' && x.val); if (it.deep && v.length > 1 && v.some(x => x.flat)) v.slice(1).forEach(x => out.push([x.at, '같은 이름을 두 곳이 나눠 씀(var가 두 번인데 안쪽 함수도 씀): ' + it.name, v[0].at]));
    });
    lost.forEach((u, k) => out.push([u.at, '어디에도 없는 이름: ' + k]));
    return out;
  }
  unused(inner) {   // problems() 뒤에. inner = 맨 위 이름은 빼고(다른 파일이 부를 수 있는 조각). 글(메뉴·onclick·트리거 이름)에 나오면 쓰는 것으로 봄
    const T = this.texts.join('\n'), out = [];
    const top = new Set(inner ? this.top.names.values() : []);
    this.each(it => { if (!it.n && !top.has(it) && !/^(arg|self)$/.test(it.kind) && !this.known.has(it.name) && !new RegExp('(^|[^\\w$])' + it.name.replace(/\$/g, '\\$') + '($|[^\\w$])').test(T)) out.push([it.at, '안 씀? ' + it.name]); });
    return out;
  }
  each(go) { const seen = new Set(); this.uses.map(u => u.s).concat(this.top).forEach(s => { for (; s && !seen.has(s); s = s.up) { seen.add(s); s.names.forEach(go); } }); }
}
// 따로 다룰 꼴(나머지는 안에 든 것을 차례로 봄). true를 돌려주면 안에 든 것도 봄
const SEE = {
  Identifier(n, s) { this.use(n, s); },
  Literal(n) { if (typeof n.value === 'string') this.texts.push(n.value); },
  TemplateElement(n) { this.texts.push(n.value.raw); },
  BlockStatement(n, s) { this.list(n.body, this.scope(s)); },
  StaticBlock(n, s) { this.list(n.body, this.scope(s, true)); },
  SwitchStatement(n, s) { const t = this.scope(s); this.see(n.discriminant, s); n.cases.forEach(c => this.see(c.test, t)); this.list(n.cases.flatMap(c => c.consequent), t); },
  VariableDeclaration(n, s) {
    n.declarations.forEach(d => { this.bind(d.id, s, n.kind !== 'var' ? 'let' : n.loop ? 'for' : 'var', isFn(d.init) ? d.init : !!d.init || n.loop); this.see(d.init, s); });
  },
  ForStatement(n, s) { const t = this.scope(s), a = n.type === 'ForStatement' ? n.init : n.left; if (a && a.type === 'VariableDeclaration') a.loop = true; [a, n.test, n.update, n.right, n.body].forEach(x => this.see(x, t)); },
  CatchClause(n, s) { const t = this.scope(s); this.bind(n.param, t, 'arg', true); this.list(n.body.body, t); },
  ClassDeclaration(n, s) {
    if (n.type === 'ClassDeclaration') this.put(s, n.id, 'let', true); else if (n.id) { s = this.scope(s); this.self(n, s); }
    this.see(n.superClass, s); n.body.body.forEach(m => { if (m.computed) this.see(m.key, s); this.see(m.type === 'StaticBlock' ? m : m.value, s); });
  },
  MemberExpression(n, s) { if (/^(window|self|globalThis|global)$/.test(n.object.name)) this.known.add(n.computed ? n.property.value : n.property.name); this.see(n.object, s); if (n.computed) this.see(n.property, s); },   // window.X로 넣거나 물어본 이름은 X로도 씀
  Property(n, s) { if (n.computed) this.see(n.key, s); this.see(n.value, s); },
  ObjectExpression(n) { const had = new Map(); n.properties.forEach(p => { if (p.type !== 'Property' || p.computed || p.kind !== 'init') return; const k = String(p.key.name || p.key.value); if (had.has(k)) this.twice.push([{ at: this.at(p), name: k }, '같은 칸이 두 번(나중 것만 남음)', { at: had.get(k) }]); had.set(k, this.at(p)); }); return true; },
  LabeledStatement(n, s) { this.see(n.body, s); },
  BreakStatement() { },
  UnaryExpression(n) { if (n.operator !== 'typeof' || n.argument.type !== 'Identifier') return true; this.known.add(n.argument.name); },   // 있는지 물어보고 쓰는 이름
  AssignmentExpression(n, s) {
    const L = n.left || n.argument; if (L.type !== 'Identifier') return true; this.use(L, s, n.operator === '='); this.see(n.right, s);
  },
  CallExpression(n, s) {
    const f = n.callee, m = f.type === 'MemberExpression' && !f.computed && f.property.name, page = IN_PAGE.has(m || f.name);
    if (m === 'assign' && n.arguments[0] && n.arguments[0].name === 'window') n.arguments.slice(1).forEach(o => (o.properties || []).forEach(p => p.key && this.known.add(p.key.name)));
    if (page) n.arguments.forEach(x => isFn(x) ? this.sent.add(x) : x.type === 'Identifier' && this.later.push([x.name, s]));
    return true;
  },
  ImportDeclaration(n, s) { n.specifiers.forEach(x => this.put(s, x.local, 'let', true)); },
  ExportNamedDeclaration(n, s) { this.see(n.declaration, s); }, MetaProperty() { },
};
SEE.ForInStatement = SEE.ForOfStatement = SEE.ForStatement; SEE.ClassExpression = SEE.ClassDeclaration; SEE.ContinueStatement = SEE.BreakStatement; SEE.UpdateExpression = SEE.AssignmentExpression; SEE.ExportDefaultDeclaration = SEE.ExportNamedDeclaration;

// ── 화면 글(.html)에서 스크립트 떼기 ── 파일 점검(filecheck.js)과 구조 보기(shape.js)가 같이 씀
// 주석과 <?…?> 자리를 줄 수를 지키며 비움
const bare = t => t.replace(/<!--[^]*?-->/g, m => m.replace(/[^\n]/g, ' ')).replace(/<\?[^]*?\?>/g, m => '0' + m.slice(1).replace(/[^\n]/g, ' '));
// 비운 글 → <script>마다 {src 부르는 주소(안에 적은 것이면 ''), code, line 코드의 첫 줄, module, run 도는 코드인지, at·to 태그의 자리}
function scriptTags(t) {
  return [...t.matchAll(/<script\b([^>]*)>([^]*?)<\/script>/gi)].map(m => {
    const of = k => (new RegExp('\\b' + k + '\\s*=\\s*["\']?([^"\'\\s>]+)', 'i').exec(m[1]) || [])[1] || '', type = of('type'), start = m.index + m[0].indexOf('>') + 1;
    return {
      src: of('src').replace(/[?#].*/, ''), code: m[2], line: t.slice(0, start).split('\n').length, module: /module/i.test(type), at: m.index, to: m.index + m[0].length,
      run: !type || /javascript|module|^text\/plain$/i.test(type),   // text/plain = 가계부처럼 코드를 글로 두었다가 자료를 받은 뒤 돌리는 것
    };
  });
}
// 화면 안에 바로 적은 코드만. 공통 화면 코드 자리는 비움(원본 common.js에서 봄)
const inline = html => scriptTags(bare(html)).filter(s => s.run && !s.src).map(s => ({ ...s, code: s.code.replace(/\/\*@common [^]*?\/\*@common-end\*\//g, m => m.replace(/[^\n]/g, ' ')) }));
module.exports = { Names, parse, bare, scriptTags, inline };
