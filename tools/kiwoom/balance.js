// 키움 계좌 잔고 조회(읽기 전용, 주문 안 나감). 실행: node tools/kiwoom/balance.js   (--raw: 응답 필드 이름을 보여 줌)
// 언제: 키움 잔고를 볼 때 · 쓰는 법: 위 줄 · 통과 기준: 보유 종목 표가 나옴
const { call, num } = require('./kw');
const RAW = process.argv.includes('--raw');
(async () => {
  let rows = [], first = null, key = '', pages = 0;
  do {
    const { j, http, cont, next } = await call('/api/dostk/acnt', 'kt00018', { qry_tp: '1', dmst_stex_tp: 'KRX' }, key);
    if (j.return_code !== 0) { console.log('조회 실패:', { http, return_code: j.return_code, return_msg: j.return_msg }); return; }
    if (!first) first = j;
    rows = rows.concat(j.acnt_evlt_remn_indv_tot || []);
    key = cont ? next : ''; pages++;
  } while (key && pages < 20);
  if (RAW) { console.log('최상위 필드:', Object.keys(first).join(', ')); console.log('종목 줄 필드:', rows[0] ? Object.keys(rows[0]).join(', ') : '(보유 종목 없음)'); }
  const W = (s, n) => String(s).padEnd(n);
  console.log('\n[보유 종목]', rows.length + '개');
  console.log(W('종목', 22) + W('수량', 8) + W('평균단가', 12) + W('현재가', 12) + W('평가손익', 14) + '수익률');
  rows.forEach(r => {
    const code = String(r.stk_cd || '').replace(/^[A-Z]/, '');
    console.log(W((r.stk_nm || code), 22) + W(num(r.rmnd_qty).toLocaleString(), 8) + W(num(r.pur_pric).toLocaleString(), 12) + W(Math.abs(num(r.cur_prc)).toLocaleString(), 12) + W(num(r.evltv_prft).toLocaleString(), 14) + (num(r.prft_rt) / (Math.abs(num(r.prft_rt)) > 1000 ? 10000 : 1)).toFixed(2) + '%');
  });
  console.log('\n[합계]', { 총매입금액: num(first.tot_pur_amt).toLocaleString(), 총평가금액: num(first.tot_evlt_amt).toLocaleString(), 총평가손익: num(first.tot_evlt_pl).toLocaleString(), 총수익률: first.tot_prft_rt, 추정예탁자산: num(first.prsm_dpst_aset_amt).toLocaleString() });
})().catch(e => console.log('실패:', e.message));
