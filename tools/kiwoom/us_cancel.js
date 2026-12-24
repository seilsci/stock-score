// 미국주식 일반 주문 취소(ust20003). 원주문번호와 티커를 지정. 그 주문 1건만 취소함.
// 언제: 낸 미국 주문을 취소할 때 · 통과 기준: 취소됐다는 답
//   node tools/kiwoom/us_cancel.js 000000062 FAST
const { call, usQuote } = require('./kw');
const [on, tk] = process.argv.slice(2);
if (!on || !tk) { console.log('사용법: node tools/kiwoom/us_cancel.js 원주문번호 티커   예) node tools/kiwoom/us_cancel.js 000000062 FAST'); process.exit(1); }
(async () => {
  const q = await usQuote(tk);
  if (!q) { console.log('종목을 못 찾음:', usQuote.lastErr || ''); return; }
  const body = { orig_ord_no: String(on).padStart(9, '0'), stex_tp: q.stex, stk_cd: q.code };
  console.log('취소 요청:', JSON.stringify(body));
  const c = await call('/api/us/ordr', 'ust20003', body);
  console.log('취소 결과:', { http: c.http, return_code: c.j.return_code, return_msg: c.j.return_msg, 취소주문번호: c.j.ord_no, 취소수량: c.j.cncl_ord_qty });
  if (c.j.return_code !== 0) console.log('안 되면 앱의 주문 → 조회/정정/취소에서 직접 취소하세요.');
})().catch(e => console.log('실패:', e.message));
