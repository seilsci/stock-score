// 묶음 81(신흥시장: 인도·브라질·홍콩·중국 본토) 자료 폴더 준비 — 지수 구성 종목 목록을 공개 출처에서 받아 data/em/lists.json·idx.json 만들고 금리·거시 자료 복사
// 언제: PC에서 시험 자료가 필요할 때(prep.sh가 부름) · 쓰는 법: node 2w_em.js · 통과 기준: 나라마다 종목 수가 나옴
//   인도  Nifty 200(없으면 100) = NSE 공개 CSV(archives.nseindia.com) → 야후 코드 <심볼>.NS
//   브라질 Ibovespa = B3 공개 조회 주소(sistemaswebb3-listados.b3.com.br) → <코드>.SA
//   홍콩  항셍지수 = 위키백과 문서 원문(SEHK 코드) → <4자리>.HK        (문서에 나온 과거 편입·제외 종목도 함께 잡힘)
//   중국  SSE 50·SSE 180·CSI 300 위키백과 문서 원문에서 상하이(6xxxxx)·선전(0·3xxxxx) 6자리 코드 → .SS / .SZ
//   ★ 받는 곳이 막히거나 형식이 바뀌면 그 나라만 건너뛰고 "받지 못함"을 출력(나머지는 계속). 키 필요 없음. 지금 상장·편입된 종목 위주라 생존 편향이 큼(묶음 97과 같음).
//   EM_MK=IN,BR 처럼 나라 일부만 고를 수 있음. EM_DATA로 저장 폴더 지정(기본 data/em).
const fs = require('fs'), path = require('path');
const MAIN = process.env.MAIN_DATA || path.join(__dirname, 'data'), D = process.env.EM_DATA || path.join(MAIN, 'em');
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; research)', 'Accept': '*/*', 'Accept-Language': 'en' };
// 주소 하나를 글로 받음(실패하면 세 번까지)
async function get(url, extra) {
  for (let t = 0; t < 3; t++) {
    try { const r = await fetch(url, { headers: { ...UA, ...(extra || {}) }, signal: AbortSignal.timeout(60000) }); if (r.ok) return await r.text(); } catch (e) {}
    await new Promise(r => setTimeout(r, 2000 * (t + 1)));
  }
  return null;
}
const csvRows = t => t.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean).map(l => { const o = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ',' && !q) { o.push(cur); cur = ''; } else cur += ch; } o.push(cur); return o.map(s => s.trim()); });
function parseNse(t) {                                           // 헤더에 Symbol·Company Name 열이 있는 CSV
  const r = csvRows(t), h = r[0].map(s => s.toLowerCase()), si = h.findIndex(s => s === 'symbol'), ni = h.findIndex(s => s.startsWith('company'));
  if (si < 0) return [];
  return r.slice(1).filter(x => x[si] && /^[A-Z0-9&\-]+$/i.test(x[si]) && !/^DUMMY/i.test(x[si])).map(x => ({ y: x[si].toUpperCase() + '.NS', name: ni >= 0 ? x[ni] : x[si] }));
}
function parseB3(t) {                                            // {results:[{cod, asset, ...}]}
  let j; try { j = JSON.parse(t); } catch (e) { return []; }
  return (j.results || []).filter(x => x && /^[A-Z]{4}\d{1,2}$/.test(String(x.cod || ''))).map(x => ({ y: x.cod + '.SA', name: x.asset || x.cod }));
}
function wiki(page) { return get(`https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&formatversion=2`).then(t => { try { return JSON.parse(t).parse.wikitext || ''; } catch (e) { return ''; } }); }
function parseHk(w) {                                            // {{SEHK|5}} 또는 SEHK: 700 같은 표기
  const s = new Set(); let m; const re = /SEHK[\s|:\]\[]*\s*0*(\d{1,5})\b/gi;
  while ((m = re.exec(w))) s.add(String(+m[1]).padStart(4, '0'));
  return [...s].map(c => ({ y: c + '.HK', name: 'HK ' + c }));
}
function parseCn(w) {                                            // SSE|600519, SZSE|000858, SHA:600000 등
  const out = new Map(); let m;
  const re = /\b(SSE|SHA|SHSE|SZSE|SHE|SZ|SH)\b[\s|:\]\[]*\s*(\d{6})\b/gi;
  while ((m = re.exec(w))) { const c = m[2], sh = /^(SSE|SHA|SHSE|SH)$/i.test(m[1]); if (sh ? /^(60|68|90)/.test(c) : /^(00|30|20)/.test(c)) out.set(c, c + (sh ? '.SS' : '.SZ')); }
  return [...out].map(([c, y]) => ({ y, name: 'CN ' + c }));
}
module.exports = { parseNse, parseB3, parseHk, parseCn, get, wiki };
if (require.main === module) (async () => {
  const only = (process.env.EM_MK || '').split(',').map(s => s.trim()).filter(Boolean), want = k => !only.length || only.includes(k);
  const L = [], IDX = {}, cnt = {};
  const put = (mk, arr, ix, idx) => { const seen = new Set(); arr.forEach(s => { if (seen.has(s.y)) return; seen.add(s.y); L.push({ y: s.y, name: s.name, mk, type: 'stock', cap: 0, ix }); }); cnt[mk] = seen.size; IDX[mk] = idx; };
  if (want('IN')) {
    let a = []; for (const f of ['ind_nifty200list.csv', 'ind_nifty100list.csv']) { const t = await get('https://archives.nseindia.com/content/indices/' + f); if (t) a = parseNse(t); if (a.length >= 50) break; }
    if (a.length >= 30) put('IN', a, 'NIFTY', '^NSEI'); else console.log('※ 인도 목록을 받지 못함(NSE 주소가 막히거나 형식이 바뀜)');
  }
  if (want('BR')) {
    const q = Buffer.from(JSON.stringify({ language: 'pt-br', pageNumber: 1, pageSize: 200, index: 'IBOV', segment: '1' })).toString('base64');
    const a = parseB3(await get('https://sistemaswebb3-listados.b3.com.br/indexProxy/indexCall/GetPortfolioDay/' + q));
    if (a.length >= 30) put('BR', a, 'IBOV', '^BVSP'); else console.log('※ 브라질 목록을 받지 못함(B3 주소가 막히거나 형식이 바뀜)');
  }
  if (want('HK')) {
    const a = parseHk(await wiki('Hang_Seng_Index'));
    if (a.length >= 30) put('HK', a, 'HSI', '^HSI'); else console.log(`※ 홍콩 목록을 받지 못함(위키백과 문서에서 ${a.length}개만 찾음)`);
  }
  if (want('CN')) {
    let a = []; for (const p of ['SSE_50_Index', 'SSE_180_Index', 'CSI_300_Index']) { a = a.concat(parseCn(await wiki(p))); }
    const m = new Map(a.map(s => [s.y, s])); a = [...m.values()];
    if (a.length >= 30) put('CN', a, 'SSE', '000001.SS'); else console.log(`※ 중국 목록을 받지 못함(위키백과 문서에서 ${a.length}개만 찾음)`);
  }
  if (!L.length) { console.log('받은 목록이 없어 멈춤'); process.exit(1); }
  fs.mkdirSync(path.join(D, 'raw2'), { recursive: true });
  fs.writeFileSync(path.join(D, 'lists.json'), JSON.stringify(L)); fs.writeFileSync(path.join(D, 'idx.json'), JSON.stringify(IDX));
  for (const f of ['rates.json', 'macro.json']) { const a = path.join(MAIN, f); if (fs.existsSync(a)) fs.copyFileSync(a, path.join(D, f)); else console.log(`※ ${a} 없음`); }
  console.log(`신흥시장 목록 ${L.length}종목(${Object.entries(cnt).map(([k, v]) => k + ' ' + v).join(' · ')}), 지수 ${Object.values(IDX).join(' ')} → ${D}`);
})();
