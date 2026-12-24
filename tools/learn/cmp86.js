// 묶음 87: 묶음 86이 저장해 둔 data/cmp86/{1,0}_*.json을 만든 시각(meta.made)만 빼고 다시 비교 (실행 시간 몇 초)
// 언제: 묶음 86을 만든 시각만 빼고 다시 견줄 때 · 쓰는 법: exp.sh가 부름(묶음 87) · 통과 기준: 다른 자리 없음
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, 'data', process.argv[2] || 'cmp86');
const strip = o => { if (o && o.meta) delete o.meta.made; return o; };
// 두 결과에서 처음 다른 자리(같으면 null)
const first = (a, b, p) => {
  if (a === b) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return p + ': ' + JSON.stringify(a) + ' ↔ ' + JSON.stringify(b);
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) { const r = first(a[k], b[k], p + '/' + k); if (r) return r; }
  return null;
};
for (const f of ['ledger.json', 'trades.json']) {
  const pa = path.join(D, '1_' + f), pb = path.join(D, '0_' + f);
  if (!fs.existsSync(pa) || !fs.existsSync(pb)) { console.log(f + '  저장된 파일 없음(묶음 86을 먼저 돌릴 것)'); continue; }
  const a = strip(JSON.parse(fs.readFileSync(pa, 'utf8'))), b = strip(JSON.parse(fs.readFileSync(pb, 'utf8')));
  const d = first(a, b, '');
  const ma = JSON.parse(fs.readFileSync(pa, 'utf8')).meta, mb = JSON.parse(fs.readFileSync(pb, 'utf8')).meta;
  console.log(f + '  ' + (d ? '다름 — 처음 다른 곳 ' + String(d).slice(0, 240) : '같음(만든 시각만 다름)') + (ma && ma.made ? '  [만든 시각 ' + ma.made + ' / ' + (mb && mb.made) + ']' : ''));
}
