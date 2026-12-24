// 미국주식 실시간 주문 확인(F4): 이 계좌에 주문·정정·취소·체결이 생기면 한 줄씩 보여 줌. 읽기만 함(주문 안 냄). 끄려면 Ctrl+C.
// 언제: 주문을 내면서 체결을 지켜볼 때 · 쓰는 법: 아래 · 통과 기준: 주문이 생기면 한 줄씩 나옴
// 실행: node tools/kiwoom/watch_orders.js [--raw]   (다른 창에서 주문을 내면 여기에 나타남)
const { getToken } = require('./kw');
const RAW = process.argv.includes('--raw');
const URL = (process.env.KIWOOM_WS || 'wss://api.kiwoom.com:10000') + '/api/websocket';
const SIDE = { '01': '매도', '02': '매수' }, KIND = { '10': '원주문', '11': '정정', '12': '취소' };
(async () => {
  if (typeof WebSocket === 'undefined') { console.log('이 Node에는 WebSocket이 없어요(Node 22 이상 필요).'); return; }
  const token = await getToken();
  const ws = new WebSocket(URL);
  ws.onopen = () => { console.log('연결됨 → 로그인 중…'); ws.send(JSON.stringify({ trnm: 'LOGIN', token })); };
  ws.onmessage = ev => {
    let m; try { m = JSON.parse(ev.data); } catch (e) { console.log('JSON 아님:', String(ev.data).slice(0, 100)); return; }
    if (m.trnm === 'PING') { ws.send(ev.data); return; }
    if (m.trnm === 'LOGIN') {
      if (m.return_code !== 0) { console.log('로그인 실패:', m.return_msg); ws.close(); return; }
      console.log('로그인 성공 → 미국 주문 확인(F4) 등록');
      ws.send(JSON.stringify({ trnm: 'REG', grp_no: '1', refresh: '1', data: [{ item: [''], type: ['F4'] }] })); return;
    }
    if (m.trnm === 'REG') { console.log('등록 결과:', m.return_code === 0 ? '정상' : '오류', m.return_msg || ''); if (m.return_code === 0) console.log('대기 중… 다른 창에서 주문을 내면 여기에 보여요. (Ctrl+C로 끝)'); return; }
    if (m.trnm === 'REAL') (m.data || []).forEach(d => {
      const v = d.values || {}, hhmmss = String(v['908'] || '').padStart(6, '0').replace(/(\d\d)(\d\d)(\d\d)/, '$1:$2:$3');
      console.log(`[${hhmmss}] ${v['302'] || d.item} ${SIDE[v['907']] || v['50072'] || ''} ${KIND[v['905']] || v['905'] || ''} ${v['900']}주 $${Number(v['901'] || 0)} ${v['50073'] || v['906'] || ''} → ${v['913'] || ''} (주문번호 ${v['9203']}${v['904'] && v['904'] !== '000000000' ? ', 원주문 ' + v['904'] : ''}${v['50841'] === '1' ? ', 예약' : ''})`);
      if (RAW) console.log('  원본:', JSON.stringify(v));
    });
  };
  ws.onerror = e => console.log('연결 오류:', e.message || '');
  ws.onclose = () => console.log('연결이 닫혔어요.');
})().catch(e => console.log('실패:', e.message));
