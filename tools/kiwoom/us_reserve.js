// 미국주식 예약주문 조회 / 취소 시험. 입력 항목 이름을 몰라서, 오류가 알려 주는 '필수입력 파라미터=이름'을 읽어 채워 가며 다시 시도함.
//   node tools/kiwoom/us_reserve.js            예약 내역 읽기만(주문 안 건드림)
//   node tools/kiwoom/us_reserve.js --cancel   목록에서 'BRK'가 들어간 첫 예약 1건만 취소 시도
const { call } = require('./kw');
const A = process.argv.slice(2), CANCEL = A.includes('--cancel');
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
const today = new Date(), D0 = ymd(today), FROM = ymd(new Date(today.getTime() - 100 * 864e5)), TO = ymd(new Date(today.getTime() + 7 * 864e5));
const arrOf = j => { for (const k of Object.keys(j)) if (Array.isArray(j[k])) return [k, j[k]]; return [null, []]; };
const missingOf = msg => { const m = /필수입력 ?파라미터=([\w,]+)/.exec(msg || ''); return m ? m[1].split(',') : []; };
const guess = (name, n, ctx) => {                                       // 필수 항목 이름 → 값 추정(시도 n번째마다 다른 후보)
  if (ctx && ctx[name] != null && ctx[name] !== '') return String(ctx[name]);
  if (/^(from|strt|start|fr)/i.test(name) || /(strt|start|fr_?dt)/i.test(name)) return FROM;
  if (/^(to|end)/i.test(name) || /(end|to_?dt)/i.test(name)) return TO;
  if (/dt$|date|_dt_/i.test(name)) return D0;
  return ['0', '1', '2', '00', '01', '02', 'A'][n % 7];
};
// id의 필수 항목을 자동으로 채워 성공할 때까지(최대 30번) 시도. 구분값 오류·'자료 없음'이면 해당 구분 항목의 값을 바꿔 가며 시도.
const CAND = ['0', '1', '2', '3', '9', '00', '01', '02'], LABEL = { '예약주문구분': 'rsrv_ord_tp', '기준일구분': 'base_dt_tp' };
async function adapt(id, body0, ctx, tag) {
  let body = { ...body0 }, n = 0, last = null; const idx = {};
  for (let i = 0; i < 30; i++) {
    const r = await call('/api/us/ordr', id, body); last = r;
    const msg = r.j.return_msg || '';
    console.log(`  ${tag || id} ${JSON.stringify(body)} → ${r.j.return_code === 0 ? '성공' : '실패 ' + msg}`);
    await new Promise(z => setTimeout(z, 300));
    if (r.j.return_code === 0) return { ok: true, j: r.j, body };
    const miss = missingOf(msg);
    if (miss.length) { n++; miss.forEach(k => { body[k] = guess(k, body[k] == null ? 0 : n, ctx); }); continue; }
    let fld = null; for (const [lab, f] of Object.entries(LABEL)) if (msg.includes(lab)) fld = f;
    if (!fld && /자료가 존재하지/.test(msg) && body.rsrv_ord_tp != null) fld = 'rsrv_ord_tp';          // 이 구분값엔 자료 없음 → 다음 값
    if (fld) { idx[fld] = (idx[fld] == null ? CAND.indexOf(String(body[fld] == null ? '' : body[fld])) : idx[fld]) + 1; if (idx[fld] >= CAND.length) break; body[fld] = CAND[idx[fld]]; continue; }
    break;
  }
  return { ok: false, j: last && last.j, body };
}
(async () => {
  let found = null;
  for (const [id, b0] of [['ust21204', { rsrv_ord_tp: '0' }], ['ust21205', { base_dt_tp: '1', rsrv_ord_tp: '0' }]]) {
    console.log('▶ ' + id);
    const res = await adapt(id, b0, { from: FROM, to: TO });
    if (!res.ok) continue;
    const [lk, rows] = arrOf(res.j);
    console.log('  응답 필드:', Object.keys(res.j).join(', '), '· 목록', lk, (rows || []).length + '건');
    if (rows && rows.length) { console.log('  줄 필드:', Object.keys(rows[0]).join(', ')); rows.slice(0, 20).forEach(x => console.log('  ', JSON.stringify(x))); found = { id, rows }; break; }
  }
  if (!found) { console.log('\n예약 내역을 못 읽었어요(위 문구를 알려 주세요).'); return; }
  if (!CANCEL) { console.log('\n읽기만 했어요. 취소하려면 --cancel 을 붙여 다시 실행하세요.'); return; }
  const row = found.rows.find(x => /BRK/i.test(JSON.stringify(x)));
  if (!row) { console.log('목록에 BRK 예약이 없어요. 취소 안 함.'); return; }
  console.log('\n취소 대상:', JSON.stringify(row));
  const ctx = { ...row, stex_tp: row.stex_tp || 'NY', stk_cd: row.stk_cd || 'BRKb' };
  const res = await adapt('ust21203', { stex_tp: ctx.stex_tp, stk_cd: ctx.stk_cd }, ctx, '취소 ust21203');
  console.log(res.ok ? '✓ 예약주문 취소 완료' : '⚠ 자동 취소 실패. 앱의 예약주문 → 조회/정정/취소에서 직접 취소하세요. 위 문구를 알려 주세요.');
})().catch(e => console.log('실패:', e.message));
