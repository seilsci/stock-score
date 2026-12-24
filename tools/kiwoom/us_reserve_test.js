// 예약 주문 연결 시험(미국): 예약 매수(ust21200) → 예약 내역에 보이는지(ust21205) → 예약 취소(ust21203).
// 언제: 예약 주문 연결을 처음 확인할 때(실제 계좌 — 사용자 확인 뒤만) · 쓰는 법: 아래 · 통과 기준: 넣기 → 보임 → 취소까지 됨
// 체결될 수 없는 가격(현재가의 20%) 1주라 돈은 안 나감. 실행: node tools/kiwoom/us_reserve_test.js [티커 기본 FAST] [--yes]
const readline = require('readline');
const { call, usQuote } = require('./kw');
const A = process.argv.slice(2), tk = A.find(a => !a.startsWith('--')) || 'FAST', YES = A.includes('--yes');
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const kstToday = ymd(new Date(Date.now() + 9 * 3600e3));
(async () => {
  const q = await usQuote(tk);
  if (!q) { console.log('시세를 못 찾음 →', usQuote.lastErr || ''); return; }
  const limit = Math.round(q.px * 0.2 * 100) / 100, qty = 1;
  if (!(limit > 0) || limit > q.px * 0.5 || limit * qty > 30) { console.log('안전 점검 실패', { limit, 현재가: q.px }); return; }
  console.log(`예약 매수: ${q.stex} ${q.code} ${qty}주 지정가 $${limit} (현재가 $${q.px}의 20% → 체결 불가)`);
  if (!YES && !/^y/i.test(await ask('실제로 예약을 넣고, 확인한 뒤 바로 취소합니다. 진행할까요? (y/n) '))) { console.log('중단했어요. 아무것도 안 보냈어요.'); return; }
  const o = await call('/api/us/ordr', 'ust21200', { rsrv_ord_tp: '1', rsrv_strt_dt: '', rsrv_end_dt: '', stex_tp: q.stex, stk_cd: q.code, ord_qty: String(qty), ord_uv: limit.toFixed(2), trde_tp: '00' });
  console.log('예약 결과:', { http: o.http, return_code: o.j.return_code, return_msg: o.j.return_msg, 예약번호: o.j.rsrv_ord_no, 주문예정일: o.j.frcs_dt });
  if (o.j.return_code !== 0 || !o.j.rsrv_ord_no) { console.log('예약이 접수되지 않았어요. 위 메시지를 알려 주세요.'); return; }
  const no = o.j.rsrv_ord_no, frcs = o.j.frcs_dt;
  // 예약 내역에 보이는지
  const from = ymd(new Date(Date.now() - 3 * 864e5)), to = ymd(new Date(Date.now() + 10 * 864e5));
  const l = await call('/api/us/ordr', 'ust21205', { fr_rsrv_dt: from, to_rsrv_dt: to, rsrv_ord_tp: '0', rsrv_cncl_yn: '0', rsrv_proc_tp: '%', slby_tp: '0', base_dt_tp: '1' });
  const rows = l.j.result_list || [], hit = rows.find(x => String(x.rsrv_ord_no).replace(/^0+/, '') === String(no).replace(/^0+/, ''));
  console.log('예약 내역 조회:', { return_code: l.j.return_code, return_msg: l.j.return_msg, 건수: rows.length, 방금예약: hit ? JSON.stringify(hit) : '(목록에 없음)' });
  // 취소: 예약일은 목록의 값 → 없으면 한국 오늘 날짜 → 주문예정일 순으로
  const dts = [...new Set([hit && hit.rsrv_dt, kstToday, frcs].filter(Boolean))];
  for (const d of dts) {
    const c = await call('/api/us/ordr', 'ust21203', { rsrv_dt: d, rsrv_ord_no: no, stex_tp: q.stex, stk_cd: q.code });
    console.log('예약 취소(예약일 ' + d + '):', { return_code: c.j.return_code, return_msg: c.j.return_msg });
    if (c.j.return_code === 0) { console.log('✓ 예약 취소 완료'); return; }
  }
  console.log('⚠ 자동 취소 실패. 앱의 예약주문 → 조회/정정/취소에서 예약번호 ' + no + ' (패스널 1주)를 직접 취소하세요. 위 문구를 알려 주세요.');
})().catch(e => console.log('실패:', e.message));
