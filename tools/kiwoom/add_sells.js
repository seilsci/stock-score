// 토스에서 판 거래(2026-11-30 종가 판매 3건)를 내 일지(시트)에 넣기. 같은 id는 다시 안 들어감.
//   node tools/kiwoom/add_sells.js            시험 모드: 넣을 내용만 보여 줌
//   node tools/kiwoom/add_sells.js --apply    실제로 저장 → 내 일지(?x=1)를 열면 보임
// 필요: 환경 변수 KIWOOM_NOTIFY_KEY (= Apps Script MY_KEY). 이미 일지에 있는 종목은 그 종목의 이름·코드를 따라감.
const fs = require('fs'), path = require('path');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8')) || [])[1];
const APPLY = process.argv.includes('--apply');
const SELLS = [   // id는 고정(다시 실행해도 중복 안 됨)
  { id: 2611300001, d: '2026-11-30', name: 'KB금융', code: '105560', qty: 11, px: 145400, fee: 239, tax: 3198 },
  { id: 2611300002, d: '2026-11-30', name: '삼성전자', code: '005930', qty: 7, px: 191700, fee: 201, tax: 2682 },
  { id: 2611300003, d: '2026-11-30', name: 'SK하이닉스', code: '000660', qty: 5, px: 1237000, fee: 927, tax: 12369 },
];
async function post(body) {
  const k = process.env.KIWOOM_NOTIFY_KEY; if (!k) throw new Error('환경 변수 KIWOOM_NOTIFY_KEY 가 없어요(Apps Script MY_KEY 와 같은 값).');
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k, ...body }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('응답이 JSON이 아니에요: ' + t.slice(0, 120)); }
}
(async () => {
  let srv = await post({ op: 'load' }); if (!srv.ok) throw new Error('시트 읽기 실패: ' + srv.err);
  for (let a = 0; a < 3; a++) {
    const data = srv.data || { v: 1, trades: [], del: [] }, T = data.trades || [], have = new Set(T.map(t => t.id)), gone = new Set(data.del || []);
    const fresh = [];
    for (const s of SELLS) {
      if (have.has(s.id) || gone.has(s.id)) { if (!a) console.log(`이미 있음/지움: ${s.name}`); continue; }
      const ex = T.find(t => String(t.code || '') === s.code) || T.find(t => (t.name || '').replace(/\s/g, '') === s.name);   // 이미 일지에 있는 종목이면 같은 이름·코드로
      const held = T.filter(t => t.code === (ex ? ex.code : s.code) && t.side !== 'D').reduce((q, t) => q + (t.side === 'B' ? t.qty : -t.qty), 0);
      if (!a) console.log(`${s.name}: 일지에 이 종목 ${ex ? '있음(코드 ' + ex.code + ')' : '없음 ← 산 기록이 없으면 판매만 따로 보여요'} · 지금 일지 보유 ${held}주 → 판매 ${s.qty}주 후 ${held - s.qty}주`);
      fresh.push({ id: s.id, d: s.d, side: 'S', name: ex ? ex.name : s.name, code: ex ? ex.code : s.code, qty: s.qty, px: s.px, cur: 'KRW', fee: s.fee, tax: s.tax });
    }
    if (!fresh.length) { console.log('새로 넣을 것이 없어요.'); return; }
    if (!APPLY) { console.log(`\n시험 모드: ${fresh.length}건을 넣을 예정이에요. 저장하려면 --apply`); return; }
    const r = await post({ op: 'save', base: srv.rev, data: { ...data, trades: T.concat(fresh) } });
    if (r.ok) { console.log(`\n✓ ${fresh.length}건 저장했어요. 내 일지(?x=1)를 새로고침하면 보여요.`); return; }
    if (r.err === 'conflict') { console.log('다른 기기가 먼저 저장해서 다시 합쳐요…'); srv = { ok: true, rev: r.rev, data: r.data }; continue; }
    console.log('저장 실패:', r.err); return;
  }
})().catch(e => console.log('실패:', e.message));
