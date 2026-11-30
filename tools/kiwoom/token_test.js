// 키움 REST API 연결 확인: 접근토큰만 받아 보고 결과(성공 여부·만료 시각)만 출력. 키·토큰 값은 화면에 찍지 않음.
// 실행: node tools/kiwoom/token_test.js   (환경 변수 KIWOOM_APPKEY, KIWOOM_SECRET 필요)
const base = process.env.KIWOOM_BASE || 'https://api.kiwoom.com';
const appkey = process.env.KIWOOM_APPKEY, secretkey = process.env.KIWOOM_SECRET;
if (!appkey || !secretkey) { console.log('환경 변수 KIWOOM_APPKEY / KIWOOM_SECRET 이 없어요. 새 터미널 창에서 다시 실행하세요.'); process.exit(1); }
console.log('키 길이:', appkey.length, secretkey.length);
fetch(base + '/oauth2/token', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json;charset=UTF-8' },
  body: JSON.stringify({ grant_type: 'client_credentials', appkey, secretkey }),
}).then(async r => {
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { console.log('JSON 아님. HTTP', r.status, t.slice(0, 200)); return; }
  console.log({ http: r.status, return_code: j.return_code, return_msg: j.return_msg, 토큰받음: !!j.token, 토큰종류: j.token_type, 만료: j.expires_dt });
}).catch(e => console.log('접속 실패:', (e.cause && (e.cause.code || e.cause.message)) || e.message));
