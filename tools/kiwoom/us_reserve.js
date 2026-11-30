// 미국주식 예약주문 조회 / 취소 시험. 입력 항목을 몰라 가능한 표기를 차례로 시도하고 응답을 그대로 보여 줌.
//   node tools/kiwoom/us_reserve.js            예약 내역 읽기만(주문 안 건드림)
//   node tools/kiwoom/us_reserve.js --cancel   목록에서 'BRK'가 들어간 첫 예약 1건만 취소 시도
const { call } = require('./kw');
const A = process.argv.slice(2), CANCEL = A.includes('--cancel');
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const today = new Date(), from = new Date(today.getTime() - 100 * 864e5), to = new Date(today.getTime() + 7 * 864e5);
const arrOf = j => { for (const k of Object.keys(j)) if (Array.isArray(j[k])) return [k, j[k]]; return [null, []]; };
const TRY = [
  ['ust21205', {}],
  ['ust21205', { from: ymd(from), to: ymd(to) }],
  ['ust21205', { strt_dt: ymd(from), end_dt: ymd(to) }],
  ['ust21204', { from: ymd(from), to: ymd(to) }],
  ['ust21204', { strt_dt: ymd(from), end_dt: ymd(to) }],
  ['ust21204', { ord_dt: ymd(today) }],
];
(async () => {
  let found = null;
  for (const [id, body] of TRY) {
    const r = await call('/api/us/ordr', id, body);
    const ok = r.j.return_code === 0, [lk, rows] = arrOf(r.j);
    console.log(`${id} ${JSON.stringify(body)} → ${ok ? '성공' : '실패'} ${ok ? '' : r.j.return_msg || r.http}`);
    if (ok) { console.log('  응답 필드:', Object.keys(r.j).join(', '), '· 목록', lk, rows.length + '건'); if (rows.length) { console.log('  줄 필드:', Object.keys(rows[0]).join(', ')); rows.slice(0, 20).forEach(x => console.log('  ', JSON.stringify(x))); found = { id, body, rows }; break; } }
  }
  if (!found) { console.log('\n예약 내역을 못 읽었어요(위 실패 문구를 알려 주세요).'); return; }
  if (!CANCEL) { console.log('\n읽기만 했어요. 취소하려면 --cancel 을 붙여 다시 실행하세요.'); return; }
  const row = found.rows.find(x => /BRK/i.test(JSON.stringify(x)));
  if (!row) { console.log('목록에 BRK 예약이 없어요. 취소 안 함.'); return; }
  console.log('\n취소 대상:', JSON.stringify(row));
  const noKeys = Object.keys(row).filter(k => /ord_no|rsvt|rsv_no|no$/i.test(k) && row[k]);
  const ex = row.stex_tp || 'NY', cd = row.stk_cd || 'BRKb', qty = String(row.ord_qty || row.rsvt_ord_qty || '0');
  let done = false;
  for (const k of noKeys) {
    for (const key of [k, 'org_ord_no', 'orig_ord_no', 'ord_no', 'rsvt_ord_no']) {
      const b = { stex_tp: ex, stk_cd: cd, [key]: row[k], ord_qty: qty };
      const c = await call('/api/us/ordr', 'ust21203', b);
      console.log('취소 시도(' + Object.keys(b).join(',') + '):', c.j.return_code, c.j.return_msg || '');
      if (c.j.return_code === 0) { console.log('✓ 예약주문 취소 완료'); done = true; break; }
    }
    if (done) break;
  }
  if (!done) console.log('⚠ 자동 취소 실패. 앱의 예약주문 → 조회/정정/취소에서 직접 취소하세요. 위 문구를 알려 주세요.');
})().catch(e => console.log('실패:', e.message));
