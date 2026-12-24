// 미국 예약 매수 1주(ust21200). 취소는 하지 않음 → 폰 앱의 예약주문 화면에서 보이는지 확인용.
// 언제: 예약 주문이 폰 앱에 보이는지 볼 때(실제 계좌 — 사용자 확인 뒤만) · 쓰는 법: 아래 · 통과 기준: 앱의 예약 화면에 보임
// 지정가 = 현재가(오늘 밤 장이 열리면 체결될 수 있음). 금액 상한 $25. 실행: node tools/kiwoom/us_reserve_buy.js [티커 기본 F] [--yes]
// 나중에 취소: node tools/kiwoom/us_reserve.js --cancel F
const readline = require('readline');
const { call, usQuote } = require('./kw');
const A = process.argv.slice(2), tk = A.find(a => !a.startsWith('--')) || 'F', YES = A.includes('--yes');
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
(async () => {
  const q = await usQuote(tk);
  if (!q) { console.log('시세를 못 찾음 →', usQuote.lastErr || ''); return; }
  const limit = Math.round(q.px * 100) / 100, qty = 1;
  if (!(limit > 0) || limit * qty > 25) { console.log(`상한($25) 초과 또는 가격 이상: ${q.code} 현재가 $${q.px}. 더 싼 종목 티커를 넣어 주세요.`); return; }
  console.log(`예약 매수: ${q.stex} ${q.code} (${q.nm}) ${qty}주 지정가 $${limit} (현재가)  ※ 오늘 밤 장이 열리면 체결될 수 있어요`);
  if (!YES && !/^y/i.test(await ask('이 예약을 실제로 넣을까요? (y/n) '))) { console.log('중단했어요. 아무것도 안 보냈어요.'); return; }
  const o = await call('/api/us/ordr', 'ust21200', { rsrv_ord_tp: '1', rsrv_strt_dt: '', rsrv_end_dt: '', stex_tp: q.stex, stk_cd: q.code, ord_qty: String(qty), ord_uv: limit.toFixed(2), trde_tp: '00' });
  console.log('예약 결과:', { http: o.http, return_code: o.j.return_code, return_msg: o.j.return_msg, 예약번호: o.j.rsrv_ord_no, 주문예정일: o.j.frcs_dt });
  if (o.j.return_code !== 0) { console.log('예약이 접수되지 않았어요. 위 메시지를 알려 주세요.'); return; }
  const l = await call('/api/us/ordr', 'ust21205', { fr_rsrv_dt: ymd(new Date(Date.now() - 3 * 864e5)), to_rsrv_dt: ymd(new Date(Date.now() + 10 * 864e5)), rsrv_ord_tp: '0', rsrv_cncl_yn: '0', rsrv_proc_tp: '%', slby_tp: '0', base_dt_tp: '1' });
  const rows = l.j.result_list || [];
  console.log('예약 내역 조회:', { return_code: l.j.return_code, return_msg: l.j.return_msg, 건수: rows.length });
  rows.forEach(x => console.log(`  ${x.rsrv_dt} #${x.rsrv_ord_no} ${x.stk_cd} ${x.slby_tp} ${Number(x.ord_qty)}주 $${Number(x.ord_uv)} 취소:${x.rsrv_cncl_yn} 처리:${x.proc_tp}`));
  console.log('이제 폰 앱의 예약주문 → 조회/정정/취소(온주)에서 보이는지 확인하세요. 오늘 밤 체결 알림은 watch_orders.js 로 볼 수 있어요.');
})().catch(e => console.log('실패:', e.message));
