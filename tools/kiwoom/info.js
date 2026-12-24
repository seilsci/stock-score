// 키움 읽기 전용 조회(주문 안 나감). 
// 언제: 예수금·현재가를 볼 때 · 쓰는 법: 아래 · 통과 기준: 오류 글 없이 값이 나옴
//   node tools/kiwoom/info.js deposit            예수금·주문가능금액
//   node tools/kiwoom/info.js price 005930 000660   현재가(여러 종목 가능)
//   node tools/kiwoom/info.js usprice NVDA "BRK B"   미국 현재가·환율(거래소는 자동으로 찾음)
//   node tools/kiwoom/info.js fills [YYYYMMDD]   그날 주문·체결 내역(기본 오늘)
//   맨 뒤에 --raw 를 붙이면 응답의 필드 이름·원본 값을 보여 줌(필드 이름 맞추기용)
const { call, num, usQuote } = require('./kw');
const args = process.argv.slice(2), RAW = args.includes('--raw'), A = args.filter(a => a !== '--raw'), cmd = A[0];
const fmt = n => num(n).toLocaleString();
const abs = n => Math.abs(num(n));
const fail = (what, r) => console.log(what + ' 실패:', { http: r.http, return_code: r.j.return_code, return_msg: r.j.return_msg });
const arrOf = j => { for (const k of Object.keys(j)) if (Array.isArray(j[k])) return [k, j[k]]; return [null, []]; };

// 예수금 보기(읽기만)
async function deposit() {
  const r = await call('/api/dostk/acnt', 'kt00001', { qry_tp: '3' });
  if (r.j.return_code !== 0) return fail('예수금', r);
  const j = r.j;
  if (RAW) console.log('필드:', Object.keys(j).join(', '));
  console.log('[예수금]', { 예수금: fmt(j.entr), 주문가능금액: fmt(j.ord_alow_amt), 'D+2 추정예수금': fmt(j.d2_entra), 출금가능금액: fmt(j.pymn_alow_amt) });
  if (RAW) console.log('원본(값이 있는 것만):', Object.fromEntries(Object.entries(j).filter(([k, v]) => typeof v === 'string' && /[1-9]/.test(v) && v.length < 30)));
}
// 한국 종목 현재가
async function price(codes) {
  if (!codes.length) { console.log('종목 코드를 넣어 주세요. 예: node tools/kiwoom/info.js price 005930'); return; }
  for (const c of codes) {
    const r = await call('/api/dostk/stkinfo', 'ka10001', { stk_cd: c });
    if (r.j.return_code !== 0) { fail(c, r); continue; }
    const j = r.j;
    if (RAW) console.log(c, '필드:', Object.keys(j).join(', '));
    console.log(c, j.stk_nm || '', '현재가', fmt(abs(j.cur_prc)) + '원', '전일대비', (j.flu_rt || '') + '%', '거래량', fmt(j.trde_qty));
  }
}
async function usdeposit() {                       // 해외주식 예수금(ust21110) + 날짜별 정산(ust21160)
  const r = await call('/api/us/acnt', 'ust21110', {});
  if (r.j.return_code !== 0) return fail('해외 예수금', r);
  const usd = (r.j.result_list || []).find(x => x.crnc_code === 'USD') || {};
  if (RAW) console.log('필드:', Object.keys(r.j).join(', '), '· 통화줄:', Object.keys(usd).join(', '));
  console.log('[해외주식 예수금]', { 원화예수금: fmt(r.j.krw_entra) + '원', 'USD 외화예수금': usd.fc_entra, 'USD 출금가능': usd.fc_pymn_alowa, 'USD 주문가능': usd.fc_ord_alowa });
  const d = await call('/api/us/acnt', 'ust21160', {});
  if (d.j.return_code !== 0) { fail('예수금 상세', d); return; }
  const j = d.j;
  console.log('[예수금 상세] 매도환율(USD)', j.usd_exch_rate, '· 해외원화주문설정금', fmt(j.krw_ord_set_amt) + '원');
  for (const k of ['d0', 'd1', 'd2', 'd3', 'd4']) console.log(`  ${k.toUpperCase()} ${j[k + '_setl_dt'] || ''}  외화예수금 $${j[k + '_usd_fx_entr']}  정산금 $${j[k + '_usd_exct_amt'] || '-'} (매수 ${j[k + '_usd_buy_excta'] || '-'} / 매도 ${j[k + '_usd_sell_excta'] || '-'})  원화환산 ${fmt(j[k + '_won_conv_alow_ch'])}원`);
}
async function usbalance() {                        // 미국 보유 종목(ust21070 원장잔고확인)
  const r = await call('/api/us/acnt', 'ust21070', { stex_tp: '', stk_cd: '' });
  if (r.j.return_code !== 0) return fail('미국 잔고', r);
  const rows = r.j.result_list || [];
  if (RAW) { console.log('최상위 필드:', Object.keys(r.j).join(', ')); console.log('줄 필드:', rows[0] ? Object.keys(rows[0]).join(', ') : '(보유 종목 없음)'); }
  console.log('[미국 보유 종목]', rows.length + '개 · 총평가 $' + r.j.tot_evlt_amt + ' · 총매입 $' + r.j.tot_prch_amt + ' · 손익 $' + r.j.tot_pl_amt + ' (' + r.j.tot_pl_rt + '%)');
  rows.forEach(x => console.log(`  ${x.stk_cd} ${x.frgn_stk_nm || ''}  보유 ${fmt(x.poss_qty)}주(매도가능 ${fmt(x.sell_alowq)})  매입단가 $${x.frgn_stk_book_uv}  현재가 $${x.now_pric}  평가 $${x.evlt_amt}  손익 ${x.pl_rt}%`));
}
// 미국 종목 현재가
async function usprice(codes) {
  if (!codes.length) { console.log('티커를 넣어 주세요. 예: node tools/kiwoom/info.js usprice NVDA'); return; }
  for (const c of codes) {
    const q = await usQuote(c);
    if (!q) { console.log(c, '→ 못 찾음 · 마지막 오류:', usQuote.lastErr || '(없음)'); continue; }
    if (RAW) console.log(c, '필드:', Object.keys(q.j).join(', '));
    console.log(c, '→', q.stex, q.code, q.nm || '', '현재가 $' + q.px.toLocaleString(), '전일대비', (q.j.flu_rt || '') + '%', '환율', q.fx);
  }
}
// 그날의 주문·체결 목록
async function fills(date) {
  const d = date || new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const r = await call('/api/dostk/acnt', 'kt00007', { ord_dt: d, qry_tp: '1', stk_bond_tp: '1', sell_tp: '0', stk_cd: '', fr_ord_no: '', dmst_stex_tp: 'KRX' });
  if (r.j.return_code !== 0) return fail('체결내역', r);
  const [, rows] = arrOf(r.j);
  if (RAW) { console.log('최상위 필드:', Object.keys(r.j).join(', ')); console.log('줄 필드:', rows[0] ? Object.keys(rows[0]).join(', ') : '(내역 없음)'); }
  console.log('[주문·체결 내역]', d, rows.length + '건');
  rows.forEach(x => console.log((x.stk_nm || x.stk_cd || '') + ' ' + (x.io_tp_nm || x.sell_tp || '') + ' 주문' + fmt(x.ord_qty) + '주 체결' + fmt(x.cntr_qty) + '주 체결가 ' + fmt(x.cntr_pric || x.cntr_uv)));
}
(async () => {
  if (cmd === 'deposit') await deposit();
  else if (cmd === 'price') await price(A.slice(1));
  else if (cmd === 'usdeposit') await usdeposit();
  else if (cmd === 'usbalance') await usbalance();
  else if (cmd === 'usprice') await usprice(A.slice(1));
  else if (cmd === 'fills') await fills(A[1]);
  else console.log('사용법: deposit | price 종목코드... | fills [YYYYMMDD]   (--raw 붙이면 필드 이름 표시)');
})().catch(e => console.log('실패:', e.message));
