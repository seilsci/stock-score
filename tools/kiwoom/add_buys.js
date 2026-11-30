// 토스에서 산 거래(2026-11-30 미국 4종목)를 내 일지(시트)에 넣기. 같은 id는 다시 안 들어감.
//   node tools/kiwoom/add_buys.js            시험 모드: 넣을 내용만 보여 줌
//   node tools/kiwoom/add_buys.js --apply    실제로 저장 → 내 일지(?x=1)를 열면 보임
// 필요: 환경 변수 KIWOOM_NOTIFY_KEY (= Apps Script MY_KEY). 이미 일지에 있는 종목은 그 종목의 이름·코드를 따라감.
const fs = require('fs'), path = require('path');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8')) || [])[1];
const APPLY = process.argv.includes('--apply');
const FX = 1341.10, FEE_RATE = 0.001;   // 토스 체결 화면의 기준 환율 · 수수료는 금액의 0.1%(남은 달러 $233과 맞음)
// 종목당 한 줄(평균 단가). 토스 보유 화면의 원금 기준: 버크셔 $1,161.60 · 에드워즈 $1,494.54 · 패스널 $1,393.08 · 푸르덴셜 $1,593.84
const SELLS = [   // id는 고정(다시 실행해도 중복 안 됨, 같은 id가 이미 있으면 이 값으로 고침)
  { id: 2611300011, d: '2026-11-30', name: '패스널', code: 'FAST', qty: 26, px: 53.58 },
  { id: 2611300012, d: '2026-11-30', name: '버크셔 해서웨이 Class B', code: 'BRK B', qty: 2, px: 580.80 },
  { id: 2611300013, d: '2026-11-30', name: '에드워즈 라이프사이언시스', code: 'EW', qty: 14, px: +(1494.54 / 14).toFixed(4) },
  { id: 2611300014, d: '2026-11-30', name: '푸르덴셜 파이낸셜', code: 'PRU', qty: 13, px: +(1593.84 / 13).toFixed(4) },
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
      if (gone.has(s.id)) { if (!a) console.log(`일지에서 지운 거래라 건너뜀: ${s.name}`); continue; }
      const ex = T.find(t => String(t.code || '') === s.code) || T.find(t => (t.name || '').replace(/\s/g, '') === s.name);   // 이미 일지에 있는 종목이면 같은 이름·코드로
      const held = T.filter(t => t.id !== s.id && t.code === (ex ? ex.code : s.code) && t.side !== 'D').reduce((q, t) => q + (t.side === 'B' ? t.qty : -t.qty), 0);
      if (!a) console.log(`${s.name}: 일지에 이 종목 ${ex ? '있음(코드 ' + ex.code + ')' : '없음 ← 산 기록이 없으면 새 종목으로 들어가요'} · 지금 일지 보유 ${held}주 → 매수 ${s.qty}주(평균 $${s.px}) 후 ${held + s.qty}주${have.has(s.id) ? ' [이미 있던 같은 거래를 이 값으로 고침]' : ''}`);
      fresh.push({ id: s.id, d: s.d, side: 'B', name: ex ? ex.name : s.name, code: ex ? ex.code : s.code, qty: s.qty, px: s.px, cur: 'USD', fx: FX, fee: Math.round(s.qty * s.px * FX * FEE_RATE), tax: 0 });
    }
    if (!fresh.length) { console.log('새로 넣을 것이 없어요.'); return; }
    if (!APPLY) { console.log(`\n시험 모드: ${fresh.length}건을 넣을 예정이에요. 저장하려면 --apply`); return; }
    const r = await post({ op: 'save', base: srv.rev, data: { ...data, trades: T.filter(t => !fresh.some(f => f.id === t.id)).concat(fresh) } });
    if (r.ok) { console.log(`\n✓ ${fresh.length}건 저장했어요. 내 일지(?x=1)를 새로고침하면 보여요.`); return; }
    if (r.err === 'conflict') { console.log('다른 기기가 먼저 저장해서 다시 합쳐요…'); srv = { ok: true, rev: r.rev, data: r.data }; continue; }
    console.log('저장 실패:', r.err); return;
  }
})().catch(e => console.log('실패:', e.message));
