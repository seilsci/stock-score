// 화면을 고친 뒤 올리기 전 점검: 저장소 파일을 작은 http 서버로 열어 페이지마다 화면 오류(pageerror) 0·주요 요소가 있는지
// node tools/dev/pages.js [폭=393] [페이지 …]   기본 index.html journal.html backtest.html (오류 있으면 종료 코드 1)
// 자료는 실제 웹 앱(API)에서 받음(script.google.com은 클라우드에서 열려 있음). 방문 집계(umami)가 막힌 오류는 셈하지 않음.
// 그림도 남김: SHOT=/경로 를 주면 페이지마다 PNG. 가계부·할 일·항공권은 household-ledger의 tools/test(모의 서버)로 시험.
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..'), W = +process.argv[2] || 393;
const PAGES = process.argv.slice(3).length ? process.argv.slice(3) : ['index.html', 'journal.html', 'backtest.html'];
const MUST = { 'index.html': ['#hint'], 'journal.html': ['.tk'], 'backtest.html': ['h1'] };   // 있어야 할 요소(journal .tk = 자료를 받아 그리고 tk.js까지 돈 것). #scrErr(오류 상자)는 오류 때만 생김 → 생기면 실패
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain' };
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': (TYPE[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }); fs.createReadStream(f).pipe(r);
}).listen(0, '127.0.0.1', async () => {
  const base = 'http://127.0.0.1:' + srv.address().port + '/', b = await chromium.launch(); let bad = 0;
  const one = async pg => {   // 페이지마다 따로 열어 오류·요소를 봄(동시에 열고 결과 줄은 PAGES 순서대로 — 2026-12-17 차례로 열던 것을 바꿔 3쪽 20초 → 7초)
    const p = await (await b.newContext({ viewport: { width: W, height: 900 } })).newPage(), errs = [], e404 = [];
    p.on('pageerror', e => errs.push(String(e).slice(0, 200)));
    p.on('response', r => { if (r.status() === 404 && r.url().startsWith(base)) e404.push(r.url().slice(base.length)); });
    await p.goto(base + pg, { waitUntil: 'load', timeout: 60000 }); await p.waitForTimeout(+process.env.WAIT || 6000);
    const miss = []; for (const s of MUST[pg] || []) if (!await p.$(s)) miss.push(s);
    const scr = await p.$eval('#scrErr', e => e.textContent.trim()).catch(() => '');
    if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, pg.replace(/\W/g, '_') + '.png'), fullPage: false });
    const ok = !errs.length && !e404.length && !miss.length && !scr;
    return { ok, line: (ok ? 'ok   ' : '틀림 ') + pg + ' (폭 ' + W + ')' + (errs.length ? ' 화면 오류: ' + errs.join(' | ') : '') + (e404.length ? ' 404: ' + e404.join(', ') : '')
      + (miss.length ? ' 없는 요소: ' + miss.join(', ') : '') + (scr ? ' 오류 상자: ' + scr.slice(0, 120) : '') };
  };
  for (const r of await Promise.all(PAGES.map(one))) { if (!r.ok) bad++; console.log(r.line); }
  for (const pg of PAGES) {   // 판 번호(var PB)가 있는 페이지는 version.txt와 맞는지(tools/dev/page_ver.py --check와 같은 검사)
    const f = path.join(ROOT, pg.replace(/\/$/, '/index.html')), h = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '', m = h.match(/var PB='([0-9a-f]{8})';/g);
    if (!m) continue;
    const v = require('crypto').createHash('md5').update(h.replace(/var PB='[0-9a-f]{8}';/, "var PB='00000000';")).digest('hex').slice(0, 8);
    const vf = path.join(path.dirname(f), 'version.txt'), cur = fs.existsSync(vf) ? fs.readFileSync(vf, 'utf8').trim() : '';
    if (m.length !== 1 || !h.includes("var PB='" + v + "';") || cur !== v) { bad++; console.log('틀림 ' + pg + ' 판 번호가 옛것 → python3 tools/dev/page_ver.py ' + pg); }
  }
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
});
