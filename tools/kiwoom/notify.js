// 주문 전 알림 메일(취소 버튼 포함) 보내기 · 취소 여부 확인. Apps Script(order.gs의 notify·status)를 부름.
//   node tools/kiwoom/notify.js test             시험 메일 1통 보내기(받는 곳 = Apps Script 소유 구글 계정 메일) → 메일의 '취소' 버튼을 눌러 보세요
//   node tools/kiwoom/notify.js status 배치이름   그 배치가 취소됐는지 확인
// 필요: 환경 변수 KIWOOM_NOTIFY_KEY (= Apps Script 스크립트 속성 MY_KEY 와 같은 값). 키는 화면에 안 찍음.
const fs = require('fs'), path = require('path');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8')) || [])[1];
async function post(body) {
  const k = process.env.KIWOOM_NOTIFY_KEY;
  if (!k) throw new Error('환경 변수 KIWOOM_NOTIFY_KEY 가 없어요(Apps Script 스크립트 속성 MY_KEY 와 같은 값).');
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k, ...body }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('Apps Script 응답이 JSON이 아니에요: ' + t.slice(0, 120)); }
}
const notify = (batch, subject, lines, stage, intro) => post({ op: 'notify', batch, subject, lines, stage, intro });
const status = batch => post({ op: 'status', batch });
module.exports = { notify, status };
if (require.main === module) (async () => {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'test') {
    const batch = 'test-' + Date.now();
    const r = await notify(batch, '자동 주문 알림 시험', ['버크셔 해서웨이 B 2주 (시험)', '패스널 26주 (시험)', '※ 실제 주문이 아니라 시험 메일이에요'], '주문 2시간 전', '아래 주문을 예정하고 있어요.');
    console.log('보냄:', r, '\n메일의 빨간 버튼을 눌러 본 뒤, 이어서 확인하세요:  node tools/kiwoom/notify.js status ' + batch);
  } else if (cmd === 'status') {
    if (!arg) { console.log('사용법: node tools/kiwoom/notify.js status 배치이름'); return; }
    console.log(await status(arg));
  } else console.log('사용법: test | status 배치이름');
})().catch(e => console.log('실패:', e.message));
