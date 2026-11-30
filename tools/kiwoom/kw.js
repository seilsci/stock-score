// 키움 REST 공용: 토큰 받기(파일에 저장해 만료 전까지 재사용) + 호출(연속 조회 헤더 처리). 키·토큰은 화면에 찍지 않음.
const fs = require('fs'), os = require('os'), path = require('path');
const BASE = process.env.KIWOOM_BASE || 'https://api.kiwoom.com';
const TOKF = path.join(os.homedir(), '.kiwoom_token.json');       // 저장소 밖(홈 폴더). 토큰 파일이라 남에게 주지 말 것
const pdt = s => { const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)$/.exec(String(s || '')); return m ? new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : 0; };
async function getToken() {
  try { const c = JSON.parse(fs.readFileSync(TOKF, 'utf8')); if (c.base === BASE && c.token && pdt(c.expires_dt) - Date.now() > 120000) return c.token; } catch (e) {}   // 만료 120초 전까지 재사용
  const appkey = process.env.KIWOOM_APPKEY, secretkey = process.env.KIWOOM_SECRET;
  if (!appkey || !secretkey) throw new Error('환경 변수 KIWOOM_APPKEY / KIWOOM_SECRET 이 없어요');
  const r = await fetch(BASE + '/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/json;charset=UTF-8' }, body: JSON.stringify({ grant_type: 'client_credentials', appkey, secretkey }) });
  const j = await r.json();
  if (!j.token) throw new Error('토큰 발급 실패: ' + (j.return_msg || r.status));
  fs.writeFileSync(TOKF, JSON.stringify({ base: BASE, token: j.token, expires_dt: j.expires_dt }), { mode: 0o600 });
  return j.token;
}
async function call(apiPath, apiId, body, contKey) {            // → {j(본문), cont(다음 페이지 있나), next}
  const token = await getToken();
  const h = { 'Content-Type': 'application/json;charset=UTF-8', authorization: 'Bearer ' + token, 'api-id': apiId };
  if (contKey) { h['cont-yn'] = 'Y'; h['next-key'] = contKey; }
  const r = await fetch(BASE + apiPath, { method: 'POST', headers: h, body: JSON.stringify(body || {}) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { throw new Error('JSON 아님 HTTP ' + r.status + ' ' + t.slice(0, 120)); }
  return { j, http: r.status, cont: r.headers.get('cont-yn') === 'Y', next: r.headers.get('next-key') || '' };
}
const num = v => { const n = Number(String(v == null ? '' : v).replace(/[^\d.\-+]/g, '')); return isFinite(n) ? n : 0; };   // "000000012345" "-000123" → 숫자
module.exports = { call, getToken, num, BASE };
