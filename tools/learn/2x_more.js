// 묶음 80(가능한 나라 전부) 자료 폴더 준비 — 위키백과 지수 문서의 표(종목 코드 열)에서 대표 지수 구성 종목을 받아 data/em2/lists.json·idx.json 만들고 금리·거시 자료 복사
// 언제: PC에서 시험 자료가 필요할 때(prep.sh가 부름) · 쓰는 법: node 2x_more.js · 통과 기준: 나라마다 종목 수(12개 미만이면 '받지 못함')
//   나라마다 문서 이름 후보와 야후 거래소 꼬리(.TO .AX .TW …)를 아래 표에 적어 둠. 문서에서 종목 코드 열(제목에 Ticker·Symbol·Code·Stock 등)을 찾아 읽음.
//   ★ 클라우드에서는 위키백과가 막혀 실제 접속은 못 해 봄 → 처음 실행에서 어느 나라가 "받지 못함"(코드 12개 미만)으로 나오면 그 나라만 빠지고 나머지는 계속.
//   EM2_MK=CA,AU 처럼 나라 일부만 고를 수 있음. 한국·미국·일본·유럽(묶음 97)·인도·브라질·홍콩·중국(묶음 81)은 이미 해서 뺌.
const fs = require('fs'), path = require('path');
const { get, wiki } = require('./2w_em.js');
const MAIN = process.env.MAIN_DATA || path.join(__dirname, 'data'), D = process.env.EM2_DATA || path.join(MAIN, 'em2');
// mk, 나라 이름, 문서 이름 후보(모두 합침), 야후 꼬리, 지수 코드, 코드 모양(검사)
const C = [
  ['CA', '캐나다(TSX 60)', ['S&P/TSX 60'], '.TO', '^GSPTSE', /^[A-Z]{1,5}([.\-][A-Z])?$/],
  ['AU', '호주(ASX 50·200)', ['S&P/ASX 50', 'S&P/ASX 200'], '.AX', '^AXJO', /^[A-Z0-9]{3,4}$/],
  ['TW', '대만(타이완 50)', ['FTSE TWSE Taiwan 50 Index', 'Taiwan 50 Index', 'TWSE Taiwan 50 Index', 'Taiwan Capitalization Weighted Stock Index'], '.TW', '^TWII', /^\d{4}$/],
  ['SG', '싱가포르(STI 30)', ['Straits Times Index', 'FTSE Straits Times Index', 'STI Index'], '.SI', '^STI', /^[A-Z0-9]{3,4}$/],
  ['MX', '멕시코(IPC)', ['S&P/BMV IPC', 'Índice de Precios y Cotizaciones', 'IPC (Mexico)'], '.MX', '^MXX', /^[A-Z]{3,8}\*?[A-Z]?$/],
  ['ZA', '남아공(JSE Top 40)', ['FTSE/JSE Top 40 Index', 'FTSE/JSE Africa Top 40 Index', 'FTSE/JSE Top 40', 'JSE Top 40'], '.JO', '^J200.JO', /^[A-Z]{3,4}$/],
  ['ID', '인도네시아(LQ45)', ['IDX LQ45', 'LQ45'], '.JK', '^JKSE', /^[A-Z]{4}$/],
  ['TH', '태국(SET50)', ['SET50 Index', 'SET50 and SET100 Index', 'SET50', 'SET Index'], '.BK', '^SET.BK', /^[A-Z0-9\-]{2,8}$/],
  ['MY', '말레이시아(KLCI 30)', ['FTSE Bursa Malaysia KLCI', 'FBM KLCI', 'FTSE Bursa Malaysia KLCI Index'], '.KL', '^KLSE', /^\d{4}$/],
  ['TR', '튀르키예(BIST 30)', ['BIST 30', 'BIST 100', 'Borsa Istanbul', 'List of companies listed on Borsa Istanbul'], '.IS', 'XU100.IS', /^[A-Z]{4,6}$/],
  ['IL', '이스라엘(TA-35)', ['TA-35 Index'], '.TA', '^TA125.TA', /^[A-Z]{3,6}$/],
  ['PL', '폴란드(WIG20)', ['WIG20', 'WIG30', 'WIG20 (index)'], '.WA', 'WIG20.WA', /^[A-Z0-9]{3,5}$/],
  ['IT', '이탈리아(FTSE MIB)', ['FTSE MIB', 'FTSE Italia All-Share'], '.MI', 'FTSEMIB.MI', /^[A-Z0-9]{2,5}$/],
  ['NO', '노르웨이(OBX)', ['OBX Index'], '.OL', 'OSEBX.OL', /^[A-Z]{3,6}$/],
  ['DK', '덴마크(OMXC25)', ['OMX Copenhagen 25'], '.CO', '^OMXC25', /^[A-Z]{3,6}([ \-][A-Z])?$/],
  ['AT', '오스트리아(ATX)', ['Austrian Traded Index', 'ATX (index)', 'Wiener Börse', 'List of Austrian companies'], '.VI', '^ATX', /^[A-Z]{3,5}$/],
  ['CL', '칠레(IPSA)', ['IPSA', 'S&P CLX IPSA', 'Índice de Precios Selectivo de Acciones'], '.SN', '^IPSA', /^[A-Z0-9\-]{3,12}$/],
  ['AR', '아르헨티나(MERVAL)', ['MERVAL', 'S&P MERVAL', 'S&P Merval', 'Merval', 'List of Argentine companies'], '.BA', '^MERV', /^[A-Z]{3,6}$/],
  ['PT', '포르투갈(PSI)', ['PSI-20', 'PSI (stock market index)', 'PSI 20', 'PSI-20 Index'], '.LS', 'PSI20.LS', /^[A-Z]{3,5}$/],
];
// 위키백과 표가 불안정한 나라(싱가포르·아르헨티나·튀르키예·멕시코·오스트리아·대만)는 야후에서 월봉이 150개월 넘게 있는 것만 확인해 둔 목록(em2_static.json)을 씀. 아르헨티나 지수는 야후에 5개월치뿐이라 비교 지수 없음.
let STATIC = {}; try { STATIC = JSON.parse(fs.readFileSync(path.join(__dirname, 'em2_static.json'), 'utf8')); } catch (e) {}
const NOIDX = new Set(['AR']);
const clean = c => { let s = String(c || '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '').replace(/<ref[^>]*\/>/gi, '').replace(/<[^>]+>/g, '');
  for (let k = 0; k < 4; k++) s = s.replace(/\{\{([^{}]*)\}\}/g, (m, a) => { const p = a.split('|').map(x => x.trim()).filter(x => x && !x.includes('=')); return p.length > 1 ? p[p.length - 1] : (p[0] || ''); });
  s = s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'''?/g, '').replace(/&nbsp;/g, ' ').trim();
  if (/^[^|]*=[^|]*\|/.test(s)) s = s.slice(s.lastIndexOf('|') + 1).trim();           // style="…" | 값
  return s.replace(/^[A-Za-z]{2,6}:\s*/, '').trim(); };
function tablesOf(w) { const out = []; let i = 0; while ((i = w.indexOf('{|', i)) >= 0) { const j = w.indexOf('\n|}', i); if (j < 0) break; out.push(w.slice(i, j)); i = j + 3; } return out; }
function parseTable(t) {                       // → { head: [..], rows: [[..]] }
  const chunks = t.split(/\n\|-[^\n]*/), rows = [];
  chunks.forEach(ch => { const cells = []; ch.split('\n').forEach(l => { if (/^[!|]/.test(l) && !/^\|[-}+]/.test(l)) l.slice(1).split(/\|\||!!/).forEach(x => cells.push(clean(x))); }); if (cells.length) rows.push({ cells, hdr: /\n!/.test('\n' + ch) }); });
  const hi = rows.findIndex(r => r.hdr && r.cells.length >= 2);
  return hi < 0 ? null : { head: rows[hi].cells, rows: rows.slice(hi + 1).filter(r => !r.hdr).map(r => r.cells) };
}
function codesFrom(w, re) {                    // 문서의 모든 표에서 코드 열을 찾아 가장 많이 맞는 표의 코드 모음
  let best = []; 
  for (const t of tablesOf(w)) { const T = parseTable(t); if (!T) continue;
    const ci = T.head.findIndex(h => /ticker|symbol|code|stock|ric|epic|tidm|trading/i.test(h)); if (ci < 0) continue;
    const ni = T.head.findIndex(h => /company|name|security|constituent/i.test(h)), out = [];
    T.rows.forEach(r => { let v = (r[ci] || '').toUpperCase().replace(/\s*\(.*$/, '').replace(/\*+$/, ''); if (re.test(v)) out.push({ v, name: (ni >= 0 && r[ni]) || v }); });
    if (out.length > best.length) best = out; }
  return best;
}
const dec = x => x.replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&[a-z]+;/g, ' ');
const txt = h => dec(h.replace(/<sup[\s\S]*?<\/sup>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
function htmlTables(h) {                      // 렌더된 문서의 모든 표 → [{head, rows}] (템플릿이 풀려 있어 위키 원문보다 안정적)
  const out = []; (h.match(/<table[\s\S]*?<\/table>/gi) || []).forEach(t => {
    const rows = (t.match(/<tr[\s\S]*?<\/tr>/gi) || []).map(r => (r.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || []).map(c => ({ th: /^<th/i.test(c), v: txt(c) }))).filter(r => r.length);
    const hi = rows.findIndex(r => r.some(c => c.th)); if (hi < 0) return;
    out.push({ head: rows[hi].map(c => c.v), rows: rows.slice(hi + 1).map(r => r.map(c => c.v)) }); });
  return out;
}
const norm = (v, re) => { v = String(v || '').toUpperCase().replace(/\[[^\]]*\]/g, '').replace(/\s*\(.*$/, '').replace(/\*+$/, '').replace(/^[A-Z]{2,6}:\s*/, '').trim(); return re.test(v) ? v : null; };
function codesFromT(Ts, re) {                  // 표 모음 → 가장 많은 코드를 가진 열(제목에 ticker류 있으면 우선, 없으면 값 모양으로)
  let best = [], via = '';
  for (const T of Ts) { if (!T) continue;
    const ni = T.head.findIndex(h => /company|name|security|constituent|issuer/i.test(h)), cols = T.head.map((h, i) => i);
    const nc = Math.max(T.head.length, ...T.rows.map(r => r.length)); for (let i = T.head.length; i < nc; i++) cols.push(i);
    for (const ci of cols) { const hd = /ticker|symbol|code|stock|ric|epic|tidm|trading|mnemonic|isin/i.test(T.head[ci] || '');
      const out = []; T.rows.forEach(r => { const v = norm(r[ci], re); if (v) out.push({ v, name: (ni >= 0 && ni !== ci && r[ni]) || v }); });
      const sc = out.length + (hd ? 0.5 : 0); if (out.length >= 10 && new Set(out.map(o => o.v)).size >= out.length * 0.8 && sc > best.length) { best = out; via = hd ? '제목' : '값 모양'; } } }
  return { list: best, via };
}
function namesFrom(Ts) {                       // 코드 열이 없는 표에서 회사 이름 열(가장 큰 표)
  let best = [];
  for (const T of Ts) { if (!T) continue; const ni = T.head.findIndex(h => /company|name|security|constituent|issuer|stock|share|firm/i.test(h)); if (ni < 0) continue;
    const out = []; T.rows.forEach(r => { const v = String(r[ni] || '').replace(/\[[^\]]*\]/g, '').trim(); if (v.length >= 3 && v.length <= 60 && !/^total|^average/i.test(v)) out.push(v); });
    const u = [...new Set(out)]; if (u.length >= 15 && u.length > best.length) best = u; }
  return best.slice(0, 80);
}
async function yahooSym(name, suf) { const t = await get(`https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(name)}&quotesCount=8&newsCount=0`); let j = null; try { j = JSON.parse(t); } catch (e) {} 
  const q = ((j && j.quotes) || []).find(x => x.symbol && x.symbol.toUpperCase().endsWith(suf.toUpperCase()) && (!x.quoteType || x.quoteType === 'EQUITY')); await new Promise(r => setTimeout(r, 250)); return q ? q.symbol : null; }
async function wikiHtml(page) { const t = await get(`https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=text&redirects=1&format=json&formatversion=2`); try { return JSON.parse(t).parse.text || ''; } catch (e) { return ''; } }
async function search(q) { const t = await get(`https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(q)}&limit=4&format=json`); try { return JSON.parse(t)[1] || []; } catch (e) { return []; } }
module.exports = { namesFrom, clean, parseTable, codesFrom, tablesOf, htmlTables, codesFromT, txt };
if (require.main === module) (async () => {
  const only = (process.env.EM2_MK || '').split(',').map(s => s.trim()).filter(Boolean), L = [], IDX = {}, cnt = {}, miss = [];
  for (const [mk, cn, pages, suf, idx, re] of C) {
    if (only.length && !only.includes(mk)) continue;
    const m = new Map(), diag = []; let names = [];
    const take = (list, suf) => list.forEach(x => { const y = x.v.replace(/[ .]/g, '-') + suf; if (!m.has(y)) m.set(y, x.name); });
    // 위키 쪽 하나에서 종목 코드를 뽑음. 표에서 열 개도 안 나오면 원문으로 한 번 더
    const tryPage = async p => {
      let h = await wikiHtml(p); if (!h) { await new Promise(r => setTimeout(r, 3000)); h = await wikiHtml(p); } const Ts = htmlTables(h); let r = codesFromT(Ts, re); const nm = namesFrom(Ts); if (nm.length > names.length) names = nm;
      if (r.list.length < 10) { const w = await wiki(p), l2 = codesFromT(tablesOf(w).map(parseTable), re); if (l2.list.length > r.list.length) r = l2; }
      diag.push(`${p}: 문서 ${h.length}자·표 ${Ts.length}개·코드 ${r.list.length}${r.via ? '(' + r.via + ')' : ''}`); take(r.list, suf); };
    for (const p of pages) await tryPage(p);
    if (m.size < 12) { for (const p of (await search(pages[0] + ' index constituents')).slice(0, 3).concat(await search(cn.replace(/\(.*/, '') + ' stock market index')).slice(0, 3)) { if (pages.includes(p)) continue; await tryPage(p); if (m.size >= 12) break; } }
    if (STATIC[mk] && STATIC[mk].length >= 15) { m.clear(); STATIC[mk].forEach(y => { if (!m.has(y)) m.set(y, y); }); diag.push(`확인해 둔 목록 ${STATIC[mk].length}개 추가`); }
    if (m.size < 12 && names.length >= 15) { let ok = 0; for (const n of names) { const y = await yahooSym(n, suf); if (y && !m.has(y)) { m.set(y, n); ok++; } } diag.push(`이름 ${names.length}개 야후 검색 → ${ok}개`); }
    if (m.size < 12) console.log('※ 진단 ' + cn + ' — ' + diag.join(' / '));
    if (m.size < 12) { miss.push(`${cn} ${m.size}개`); continue; }
    m.forEach((name, y) => L.push({ y, name, mk, cn, type: 'stock', cap: 0, ix: mk })); if (!NOIDX.has(mk)) IDX[mk] = idx; cnt[mk] = m.size;
  }
  if (miss.length) console.log('※ 받지 못한 나라(코드 12개 미만): ' + miss.join(' · '));
  if (!L.length) { console.log('받은 목록이 없어 멈춤'); process.exit(1); }
  fs.mkdirSync(path.join(D, 'raw2'), { recursive: true });
  fs.writeFileSync(path.join(D, 'lists.json'), JSON.stringify(L)); fs.writeFileSync(path.join(D, 'idx.json'), JSON.stringify(IDX));
  for (const f of ['rates.json', 'macro.json']) { const a = path.join(MAIN, f); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(D, f)); else console.log(`※ ${a} 없음`); }
  console.log(`추가 나라 ${Object.keys(cnt).length}곳 ${L.length}종목(${Object.entries(cnt).map(([k, v]) => k + ' ' + v).join(' · ')}) → ${D}`);
})();
