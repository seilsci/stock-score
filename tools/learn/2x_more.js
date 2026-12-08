// 묶음 80(가능한 나라 전부) 자료 폴더 준비 — 위키백과 지수 문서의 표(종목 코드 열)에서 대표 지수 구성 종목을 받아 data/em2/lists.json·idx.json 만들고 금리·거시 자료 복사
//   나라마다 문서 이름 후보와 야후 거래소 꼬리(.TO .AX .TW …)를 아래 표에 적어 둠. 문서에서 종목 코드 열(제목에 Ticker·Symbol·Code·Stock 등)을 찾아 읽음.
//   ★ 클라우드에서는 위키백과가 막혀 실제 접속은 못 해 봄 → 처음 실행에서 어느 나라가 "받지 못함"(코드 15개 미만)으로 나오면 그 나라만 빠지고 나머지는 계속.
//   EM2_MK=CA,AU 처럼 나라 일부만 고를 수 있음. 한국·미국·일본·유럽(묶음 97)·인도·브라질·홍콩·중국(묶음 81)은 이미 해서 뺌.
const fs = require('fs'), path = require('path');
const { get, wiki } = require('./2w_em.js');
const MAIN = process.env.MAIN_DATA || path.join(__dirname, 'data'), D = process.env.EM2_DATA || path.join(MAIN, 'em2');
// mk, 나라 이름, 문서 이름 후보(모두 합침), 야후 꼬리, 지수 코드, 코드 모양(검사)
const C = [
  ['CA', '캐나다(TSX 60)', ['S&P/TSX 60'], '.TO', '^GSPTSE', /^[A-Z]{1,5}([.\-][A-Z])?$/],
  ['AU', '호주(ASX 50·200)', ['S&P/ASX 50', 'S&P/ASX 200'], '.AX', '^AXJO', /^[A-Z0-9]{3,4}$/],
  ['TW', '대만(타이완 50)', ['FTSE TWSE Taiwan 50 Index'], '.TW', '^TWII', /^\d{4}$/],
  ['SG', '싱가포르(STI 30)', ['Straits Times Index'], '.SI', '^STI', /^[A-Z0-9]{3,4}$/],
  ['MX', '멕시코(IPC)', ['S&P/BMV IPC'], '.MX', '^MXX', /^[A-Z]{3,8}\*?[A-Z]?$/],
  ['ZA', '남아공(JSE Top 40)', ['FTSE/JSE Top 40 Index', 'FTSE/JSE Africa Top 40 Index'], '.JO', '^J200.JO', /^[A-Z]{3,4}$/],
  ['ID', '인도네시아(LQ45)', ['IDX LQ45', 'LQ45'], '.JK', '^JKSE', /^[A-Z]{4}$/],
  ['TH', '태국(SET50)', ['SET50 Index', 'SET50 and SET100 Index'], '.BK', '^SET.BK', /^[A-Z0-9\-]{2,8}$/],
  ['MY', '말레이시아(KLCI 30)', ['FTSE Bursa Malaysia KLCI'], '.KL', '^KLSE', /^\d{4}$/],
  ['TR', '튀르키예(BIST 30)', ['BIST 30'], '.IS', 'XU100.IS', /^[A-Z]{4,6}$/],
  ['IL', '이스라엘(TA-35)', ['TA-35 Index'], '.TA', '^TA125.TA', /^[A-Z]{3,6}$/],
  ['PL', '폴란드(WIG20)', ['WIG20'], '.WA', 'WIG20.WA', /^[A-Z0-9]{3,5}$/],
  ['IT', '이탈리아(FTSE MIB)', ['FTSE MIB'], '.MI', 'FTSEMIB.MI', /^[A-Z0-9]{2,5}$/],
  ['NO', '노르웨이(OBX)', ['OBX Index'], '.OL', 'OSEBX.OL', /^[A-Z]{3,6}$/],
  ['DK', '덴마크(OMXC25)', ['OMX Copenhagen 25'], '.CO', '^OMXC25', /^[A-Z]{3,6}([ \-][A-Z])?$/],
  ['AT', '오스트리아(ATX)', ['Austrian Traded Index'], '.VI', '^ATX', /^[A-Z]{3,5}$/],
  ['CL', '칠레(IPSA)', ['IPSA'], '.SN', '^IPSA', /^[A-Z0-9\-]{3,12}$/],
  ['AR', '아르헨티나(MERVAL)', ['MERVAL'], '.BA', '^MERV', /^[A-Z]{3,6}$/],
  ['PH', '필리핀(PSEi)', ['PSE Composite Index', 'PSEi'], '.PS', 'PSEI.PS', /^[A-Z0-9]{2,6}$/],
  ['PT', '포르투갈(PSI)', ['PSI-20', 'PSI (stock market index)'], '.LS', 'PSI20.LS', /^[A-Z]{3,5}$/],
];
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
module.exports = { clean, parseTable, codesFrom, tablesOf };
if (require.main === module) (async () => {
  const only = (process.env.EM2_MK || '').split(',').map(s => s.trim()).filter(Boolean), L = [], IDX = {}, cnt = {}, miss = [];
  for (const [mk, cn, pages, suf, idx, re] of C) {
    if (only.length && !only.includes(mk)) continue;
    const m = new Map();
    for (const p of pages) { const w = await wiki(p); codesFrom(w, re).forEach(x => { const y = x.v.replace(/[ .]/g, '-') + suf; if (!m.has(y)) m.set(y, x.name); }); }
    if (m.size < 15) { miss.push(`${cn} ${m.size}개`); continue; }
    m.forEach((name, y) => L.push({ y, name, mk, cn, type: 'stock', cap: 0, ix: mk })); IDX[mk] = idx; cnt[mk] = m.size;
  }
  if (miss.length) console.log('※ 받지 못한 나라(코드 15개 미만): ' + miss.join(' · '));
  if (!L.length) { console.log('받은 목록이 없어 멈춤'); process.exit(1); }
  fs.mkdirSync(path.join(D, 'raw2'), { recursive: true });
  fs.writeFileSync(path.join(D, 'lists.json'), JSON.stringify(L)); fs.writeFileSync(path.join(D, 'idx.json'), JSON.stringify(IDX));
  for (const f of ['rates.json', 'macro.json']) { const a = path.join(MAIN, f); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(D, f)); else console.log(`※ ${a} 없음`); }
  console.log(`추가 나라 ${Object.keys(cnt).length}곳 ${L.length}종목(${Object.entries(cnt).map(([k, v]) => k + ' ' + v).join(' · ')}) → ${D}`);
})();
