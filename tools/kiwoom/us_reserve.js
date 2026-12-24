// 미국주식 예약주문 조회(ust21205) / 취소(ust21203). 공식 스펙대로.
// 언제: 예약 주문을 보거나 취소할 때 · 쓰는 법: 아래 · 통과 기준: 예약 목록 또는 취소됐다는 답
//   node tools/kiwoom/us_reserve.js                 최근 예약 내역 읽기만
//   node tools/kiwoom/us_reserve.js --cancel BRK     목록에서 종목코드에 'BRK'가 들어간 미취소 예약 1건만 취소
// ※ 앱의 '소수점' 예약주문은 이 목록(주문수량 단위 1주)에 안 나올 수 있어요. 그땐 앱에서 직접 취소하세요.
const { call } = require('./kw');
const A = process.argv.slice(2), ci = A.indexOf('--cancel'), CANCEL = ci >= 0, WHO = CANCEL ? (A[ci + 1] || '') : '';
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const today = new Date(), FROM = ymd(new Date(today.getTime() - 30 * 864e5)), TO = ymd(new Date(today.getTime() + 7 * 864e5));
(async () => {
  const r = await call('/api/us/ordr', 'ust21205', { fr_rsrv_dt: FROM, to_rsrv_dt: TO, rsrv_ord_tp: '0', rsrv_cncl_yn: '0', rsrv_proc_tp: '%', slby_tp: '0', base_dt_tp: '1' });
  console.log('예약 내역 조회:', { http: r.http, return_code: r.j.return_code, return_msg: r.j.return_msg });
  const rows = r.j.result_list || [];
  console.log('건수:', rows.length);
  rows.forEach(x => console.log(`  ${x.rsrv_dt} #${x.rsrv_ord_no} ${x.stk_cd} ${x.frgn_stk_nm || x.stk_nm || ''} ${x.slby_tp} ${Number(x.ord_qty)}주 $${Number(x.ord_uv)} ${x.frgn_trde_nm || x.trde_nm || ''} 취소:${x.rsrv_cncl_yn} 처리:${x.proc_tp} ${x.err_cntn || ''}`));
  if (rows[0] && process.argv.includes('--raw')) console.log('필드:', Object.keys(rows[0]).join(', '));
  if (!CANCEL) { if (!rows.length) console.log('(소수점 예약은 여기 안 나올 수 있어요. 앱에서 확인하세요.)'); return; }
  const t = rows.find(x => new RegExp(WHO, 'i').test(x.stk_cd || '') && !/^(Y|취소)/.test(String(x.rsrv_cncl_yn || '')));
  if (!t) { console.log(`목록에 '${WHO}' 미취소 예약이 없어요. 취소 안 함. (소수점 예약이면 앱에서 직접 취소)`); return; }
  const ex = { 미국: 'NY' }[t.stex_nm] || 'NY';
  const stex = t.stex_tp || (/BRK/i.test(t.stk_cd) ? 'NY' : ex);
  const body = { rsrv_dt: t.rsrv_dt, rsrv_ord_no: t.rsrv_ord_no, stex_tp: stex, stk_cd: t.stk_cd };
  console.log('취소 요청:', JSON.stringify(body));
  const c = await call('/api/us/ordr', 'ust21203', body);
  console.log('취소 결과:', { return_code: c.j.return_code, return_msg: c.j.return_msg });
  if (c.j.return_code !== 0) console.log('거래소 값이 달라서 실패했을 수 있어요(ND/NY/NA). 메시지를 알려 주세요.');
})().catch(e => console.log('실패:', e.message));
