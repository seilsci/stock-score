// 한국 주식 주문(kt10000 매수 · kt10001 매도 · kt10003 취소). 기본은 시험 모드(안 보냄), 실제 전송은 --send.
// 언제: 한국 주식을 손으로 주문할 때(자동 주문은 멈춤, notes/06) · 쓰는 법: 아래 · 통과 기준: 주문번호가 나옴(시험 모드는 보낼 내용만)
//   node tools/kiwoom/kr_order.js buy  005930 1 --type close          매수 1주, 시간외 종가(장마감후시간외, 그날 종가로 체결)
//   node tools/kiwoom/kr_order.js sell 005930 1 --type limit --price 70000 --send
//   node tools/kiwoom/kr_order.js cancel 005930 0000123               주문번호로 취소(잔량 전부)
//   node tools/kiwoom/kr_order.js test 종목코드                        연결 시험: 싼 종목(1만 원 이하) 1주를 현재가의 75% 지정가로 넣고 바로 취소(체결될 수 없는 가격)
//   --type: limit(0 보통, --price 필요) · market(3 시장가) · close(81 장마감후시간외 = 종가) · pre(61 장시작전시간외)
//   옵션: --cap 원(주문 금액 상한, 기본 500000) · --send(실제 전송) · --yes(확인 건너뛰기)
// ※ 시간외 종가(close)는 오후 3시 40분~4시에만 체결돼요. 상대 물량이 없으면 체결 안 될 수 있어요(보장 아님).
const readline = require('readline');
const { call, num } = require('./kw');
const A = process.argv.slice(2), cmd = A[0];
const opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }, has = k => A.includes('--' + k);
const SEND = has('send'), YES = has('yes'), CAP = +opt('cap', 500000);
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
const TYPES = { limit: '0', market: '3', close: '81', pre: '61' };
const TNAME = { limit: '지정가(보통)', market: '시장가', close: '시간외 종가(장마감후)', pre: '장시작전 시간외' };
const tickOf = p => p < 2000 ? 1 : p < 5000 ? 5 : p < 20000 ? 10 : p < 50000 ? 50 : p < 200000 ? 100 : p < 500000 ? 500 : 1000;   // 호가단위(코스피 기준, 2만원 미만은 코스닥도 같음)
const down = p => Math.floor(p / tickOf(p)) * tickOf(p);
const kst = () => new Date(Date.now() + 9 * 3600e3), hm = () => { const d = kst(); return d.getUTCHours() * 100 + d.getUTCMinutes(); }, wk = () => ![0, 6].includes(kst().getUTCDay());
async function quote(code) { const q = await call('/api/dostk/stkinfo', 'ka10001', { stk_cd: code }); if (q.j.return_code !== 0) throw new Error('시세 실패: ' + (q.j.return_msg || q.http)); return { px: Math.abs(num(q.j.cur_prc)), nm: q.j.stk_nm }; }
// 한국 주식 주문 하나(side = buy·sell, type = 지정가·시장가)
async function order(side, code, qty, type, price) {
  const api = side === 'buy' ? 'kt10000' : 'kt10001';
  const body = { dmst_stex_tp: 'KRX', stk_cd: code, ord_qty: String(qty), ord_uv: type === 'limit' ? String(price) : '', trde_tp: TYPES[type], cond_uv: '' };
  const r = await call('/api/dostk/ordr', api, body);
  return r;
}
// 주문 하나를 남은 수량 모두 취소
async function cancel(code, no) {
  return call('/api/dostk/ordr', 'kt10003', { dmst_stex_tp: 'KRX', orig_ord_no: String(no).padStart(7, '0'), stk_cd: code, cncl_qty: '0' });
}
(async () => {
  if (cmd === 'cancel') {
    const [, code, no] = A; if (!code || !no) { console.log('사용법: node tools/kiwoom/kr_order.js cancel 종목코드 주문번호'); return; }
    const c = await cancel(code, no); console.log('취소 결과:', { return_code: c.j.return_code, return_msg: c.j.return_msg, 새주문번호: c.j.ord_no, 취소수량: c.j.cncl_qty }); return;
  }
  if (cmd === 'test') {
    const code = A[1]; if (!code) { console.log('사용법: node tools/kiwoom/kr_order.js test 종목코드 (현재가 1만 원 이하인 종목)'); return; }
    const q = await quote(code); const lim = down(Math.round(q.px * 0.75));
    if (!(q.px > 0) || q.px > 13000) { console.log(`${code} ${q.nm || ''} 현재가 ${q.px}원 → 이 시험은 1만 원대 이하 종목으로만 해요(원화 예수금이 적어서).`); return; }
    if (!(wk() && hm() >= 900 && hm() < 1530)) console.log('⚠ 지금은 한국 정규장 시간(평일 9:00~15:30)이 아니에요. 접수가 안 될 수 있어요.');
    console.log(`시험: ${code} ${q.nm} 매수 1주 지정가 ${lim}원 (현재가 ${q.px}원의 75% → 체결 불가 가격) → 접수되면 바로 취소`);
    if (!YES && !/^y/i.test(await ask('실제로 보내고 바로 취소합니다. 진행할까요? (y/n) '))) { console.log('중단했어요. 아무것도 안 보냈어요.'); return; }
    const o = await order('buy', code, 1, 'limit', lim);
    console.log('주문 결과:', { http: o.http, return_code: o.j.return_code, return_msg: o.j.return_msg, 주문번호: o.j.ord_no });
    if (o.j.return_code !== 0 || !o.j.ord_no) { console.log('접수되지 않았어요. 위 메시지를 알려 주세요.'); return; }
    const c = await cancel(code, o.j.ord_no);
    console.log('취소 결과:', { return_code: c.j.return_code, return_msg: c.j.return_msg, 새주문번호: c.j.ord_no, 취소수량: c.j.cncl_qty });
    console.log(c.j.return_code === 0 ? '✓ 주문→취소 확인 완료' : '⚠ 자동 취소 실패. 앱에서 직접 취소하세요(주문번호 ' + o.j.ord_no + ').'); return;
  }
  if (cmd === 'buy' || cmd === 'sell') {
    const [, code, qs] = A, qty = Math.floor(+qs), type = opt('type', 'limit'), price = +opt('price', 0);
    if (!code || !(qty > 0)) { console.log('사용법: node tools/kiwoom/kr_order.js buy|sell 종목코드 수량 --type limit|market|close|pre [--price 원] [--send]'); return; }
    if (!TYPES[type]) { console.log('--type 은 limit, market, close, pre 중 하나예요.'); return; }
    if (type === 'limit' && !(price > 0)) { console.log('지정가는 --price 가 필요해요.'); return; }
    const q = await quote(code), unit = type === 'limit' ? price : q.px, cost = unit * qty;
    console.log(`${cmd === 'buy' ? '매수' : '매도'} ${code} ${q.nm || ''} ${qty}주 · ${TNAME[type]}${type === 'limit' ? ' ' + price + '원' : ''} · 현재가 ${q.px}원 · 예상 ${Math.round(cost).toLocaleString()}원`);
    if (cost > CAP) { console.log(`금액 상한(${CAP.toLocaleString()}원)을 넘어요. 더 크게 하려면 --cap 을 올리세요.`); return; }
    if (type === 'close' && !(wk() && hm() >= 1540 && hm() < 1600)) console.log('⚠ 시간외 종가는 평일 15:40~16:00에만 체결돼요(지금은 아니에요).');
    if (!SEND) { console.log('\n시험 모드라 아무것도 안 보냈어요. 실제로 보내려면 --send 를 붙이세요.'); return; }
    if (!YES && !/^(예|y)/i.test(await ask('실제로 주문합니다. 진행할까요? (예/y) '))) { console.log('중단했어요.'); return; }
    const o = await order(cmd, code, qty, type, price);
    console.log('주문 결과:', { http: o.http, return_code: o.j.return_code, return_msg: o.j.return_msg, 주문번호: o.j.ord_no }); return;
  }
  console.log('사용법: buy|sell 종목코드 수량 --type limit|market|close|pre · cancel 종목코드 주문번호 · test 종목코드   (자세한 설명은 파일 위쪽 주석)');
})().catch(e => console.log('실패:', e.message));
