// 묶음 71: 인도 ETF를 목록(data/lists.json)에 강제로 넣음(이미 있으면 건너뜀). 미국 상장 4개(us_etf.json의 INDA·EPI·SMIN·INDY) + 한국 상장 인도 ETF(네이버 ETF 목록에서 이름에 '인도'가 든 것, 레버리지·인버스·선물 제외; 못 받으면 야후에서 확인한 KOSEF 인도Nifty50 200250 하나만).
// 결과: data/lists.json 갱신, data/india_syms.txt(쉼표로 구분한 야후 심볼) — exp.sh run71이 FORCE_SYMS로 3_build에 넘김
const fs = require('fs'), path = require('path');
const DATA = process.env.DATA || path.join(__dirname, 'data'), f = path.join(DATA, 'lists.json');
const L = JSON.parse(fs.readFileSync(f, 'utf8')), have = new Set(L.map(s => s.y)), add = [];
const U = JSON.parse(fs.readFileSync(path.join(__dirname, 'us_etf.json'), 'utf8')).etfs;
for (const y of ['INDA', 'EPI', 'SMIN', 'INDY']) { const e = U.find(x => x.y === y); if (e && !have.has(y)) add.push({ mk: 'US', code: e.y, name: e.name, type: 'etf', cap: e.cap, y: e.y }); }
const EX = /레버리지|인버스|선물|2X|곱버스|채권|국채/;
(async () => {
  let kr = [];
  try {
    const r = await fetch('https://finance.naver.com/api/sise/etfItemList.nhn', { headers: { 'User-Agent': 'Mozilla/5.0' } });
    const j = JSON.parse(new TextDecoder('euc-kr').decode(await r.arrayBuffer()));
    kr = (j.result.etfItemList || []).filter(e => /인도/.test(e.itemname) && !EX.test(e.itemname)).map(e => ({ code: e.itemcode, name: e.itemname, cap: +e.marketSum || 1000 }));
  } catch (e) { console.log('(네이버 ETF 목록을 못 받음 → 대체 목록 사용: ' + String((e && e.message) || e).slice(0, 60) + ')'); }
  if (!kr.length) kr = [{ code: '200250', name: 'KOSEF 인도Nifty50(합성)', cap: 1000 }];
  for (const e of kr) { const y = e.code + '.KS'; if (!have.has(y)) add.push({ mk: 'KOSPI', code: e.code, name: e.name, type: 'etf', cap: e.cap, y }); }
  fs.writeFileSync(f, JSON.stringify(L.concat(add)));
  const syms = ['INDA', 'EPI', 'SMIN', 'INDY'].concat(kr.map(e => e.code + '.KS'));
  fs.writeFileSync(path.join(DATA, 'india_syms.txt'), syms.join(','));
  console.log(`인도 ETF ${syms.length}개(${syms.join(' ')}) 중 새로 목록에 넣은 것 ${add.length}개: ${add.map(s => s.y + ' ' + s.name).join(' | ') || '없음(이미 있음)'}`);
})();
