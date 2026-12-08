// 묶음 97(처음 보는 시장) 자료 폴더 준비: intl_lists.json(일본·영국·유럽 지수 구성 종목, pytickersymbols MIT) → data/intl/lists.json·idx.json, 금리·거시 자료 복사
//   그다음 exp.sh가 DATA=data/intl 로 2_download.js(월봉) → 2c_firstday.js(첫날 가격) → 3_build.js(events) → 7_backtest.js(AD9=97) 순서로 돌림
//   INTL_MK=JP,UK 처럼 시장 일부만 고를 수 있음(기본 전부). 네트워크 안 씀.
const fs = require('fs'), path = require('path');
const SRC = path.join(__dirname, 'intl_lists.json'), MAIN = process.env.MAIN_DATA || path.join(__dirname, 'data'), D = process.env.INTL_DATA || path.join(MAIN, 'intl');
fs.mkdirSync(path.join(D, 'raw2'), { recursive: true });
const J = JSON.parse(fs.readFileSync(SRC, 'utf8'));
const only = (process.env.INTL_MK || '').split(',').map(s => s.trim()).filter(Boolean);
const list = J.list.filter(s => !only.length || only.includes(s.mk)).map(s => ({ y: s.y, name: s.name, mk: s.mk, type: 'stock', cap: 0, ix: s.ix }));
fs.writeFileSync(path.join(D, 'lists.json'), JSON.stringify(list));
const idx = {}; Object.entries(J.idx).forEach(([k, y]) => { if (k === 'EU' || list.some(s => s.mk === k)) idx[k] = y; });
fs.writeFileSync(path.join(D, 'idx.json'), JSON.stringify(idx));
for (const f of ['rates.json', 'macro.json']) {
  const a = path.join(MAIN, f);
  if (fs.existsSync(a)) fs.copyFileSync(a, path.join(D, f));
  else console.log(`※ ${a} 없음 — ${f === 'rates.json' ? '금리 판단(국채10년)을 못 씀: 먼저 stock_learn.bat(2e_rates.js)' : '거시 지표 빈 값(점수 모델 A는 안 씀)'}`);
}
const cnt = {}; list.forEach(s => { cnt[s.mk] = (cnt[s.mk] || 0) + 1; });
console.log(`해외 목록 ${list.length}종목(${Object.entries(cnt).map(([k, v]) => k + ' ' + v).join(' · ')}), 지수 ${Object.values(idx).join(' ')} → ${D}`);
