// 실제 주문·취소 연결 시험(미국). 버크셔 B 1주를 현재가의 20% 지정가로 넣고 → 받은 주문번호로 바로 취소.
// 체결될 수 없는 가격이라 돈은 안 나감(접수되면 증거금만 잠깐 잡힘). 실행: node tools/kiwoom/us_order_test.js [티커 기본 'BRK B'] [--yes]
// 취소가 실패하면 앱의 '조회/정정/취소'에서 직접 취소하세요.
const readline = require('readline');
const { call, usQuote } = require('./kw');
const A = process.argv.slice(2), tk = A.find(a => !a.startsWith('--')) || 'BRK B', YES = A.includes('--yes');
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
(async () => {
  const q = await usQuote(tk);
  if (!q) { console.log('시세를 못 찾음 →', usQuote.lastErr || ''); return; }
  const limit = Math.round(q.px * 0.2 * 100) / 100, qty = 1;
  if (!(limit > 0) || limit > q.px * 0.5 || limit * qty > 200) { console.log('안전 점검 실패: 지정가가 비정상이에요', { limit, 현재가: q.px }); return; }
  console.log(`주문: ${q.stex} ${q.code} (${q.nm}) 매수 ${qty}주 지정가 $${limit} (현재가 $${q.px}의 20% → 체결 불가 가격)`);
  if (!YES && !/^y/i.test(await ask('이 주문을 실제로 보내고 바로 취소합니다. 진행할까요? (y/n) '))) { console.log('중단했어요. 아무것도 안 보냈어요.'); return; }
  const o = await call('/api/us/ordr', 'ust20000', { stex_tp: q.stex, stk_cd: q.code, ord_qty: String(qty), ord_uv: limit.toFixed(2), trde_tp: '00' });
  console.log('주문 결과:', { http: o.http, return_code: o.j.return_code, return_msg: o.j.return_msg, 주문번호: o.j.ord_no, 종목: o.j.stk_nm, 외화예수금: o.j.fc_entra, 사용증거금: o.j.trst_prof_ch });
  if (o.j.return_code !== 0 || !o.j.ord_no) { console.log('주문이 접수되지 않았어요. 위 메시지를 알려 주세요. (취소할 주문 없음)'); return; }
  const on = o.j.ord_no;
  const bodies = [
    { stex_tp: q.stex, org_ord_no: on, stk_cd: q.code, ord_qty: String(qty) },
    { stex_tp: q.stex, orig_ord_no: on, stk_cd: q.code, ord_qty: String(qty) },
    { stex_tp: q.stex, ord_no: on, stk_cd: q.code, ord_qty: String(qty) },
  ];
  for (const b of bodies) {
    const c = await call('/api/us/ordr', 'ust20003', b);
    console.log('취소 시도(' + Object.keys(b).join(',') + '):', { http: c.http, return_code: c.j.return_code, return_msg: c.j.return_msg });
    if (c.j.return_code === 0) { console.log('✓ 취소 완료'); return; }
  }
  console.log('⚠ 자동 취소 실패. 앱 → 주문 → 조회/정정/취소에서 방금 주문(' + on + ')을 직접 취소하세요. 위 오류 문구를 알려 주세요.');
})().catch(e => console.log('실패:', e.message));
