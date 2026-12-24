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
const EXF = path.join(os.homedir(), '.kiwoom_ex.json');                 // 티커 → 거래소·키움 티커 기억(저장소 밖)
const sleepMs = ms => new Promise(r => setTimeout(r, ms));
function tickerVariants(t) {                                             // 시트 티커('BRK B')가 키움에서는 'BRKb' 등 다를 수 있어 몇 가지를 시도
  const o = String(t).toUpperCase(), set = [o], m = /^([A-Z]+)[ .\-]([A-Z])$/.exec(o);
  if (m) { set.push(m[1] + m[2].toLowerCase(), m[1] + '.' + m[2], m[1] + '-' + m[2], m[1] + ' ' + m[2]); }
  return [...new Set(set)];
}
async function usQuote(ticker) {                                         // → {stex, code, nm, px, fx, j} | null  (미국 현재가 usa20100, 거래소를 모르면 ND·NY·NA 차례로)
  let EX = {}; try { EX = JSON.parse(fs.readFileSync(EXF, 'utf8')); } catch (e) {}
  const tried = [];
  const cand = []; const k0 = EX[String(ticker).toUpperCase()]; if (k0) cand.push([k0.stex, k0.code]);
  for (const v of tickerVariants(ticker)) for (const ex of ['ND', 'NY', 'NA']) cand.push([ex, v]);
  for (const [ex, code] of cand) {
    if (tried.includes(ex + code)) continue; tried.push(ex + code);
    let r = null, err = '';
    for (let t = 0; t < 3 && !r; t++) {                                  // 502 같은 일시 오류는 잠깐 쉬고 다시(최대 3번)
      try { r = await call('/api/us/mrkcond', 'usa20100', { stex_tp: ex, stk_cd: code }); } catch (e) { err = e.message; await sleepMs(1500 * (t + 1)); }
    }
    await sleepMs(350);
    if (!r) { usQuote.lastErr = ex + ' ' + code + ': ' + err.slice(0, 80); continue; }
    const j = r.j, px = Math.abs(num(j.cur_prc));
    if (j.return_code !== 0) usQuote.lastErr = ex + ' ' + code + ': ' + (j.return_msg || j.return_code);
    if (j.return_code === 0 && px > 0) { EX[String(ticker).toUpperCase()] = { stex: ex, code }; try { fs.writeFileSync(EXF, JSON.stringify(EX)); } catch (e) {} return { stex: ex, code, nm: j.stk_nm, px, fx: num(j.base_exrt), j }; }
  }
  return null;
}
const JOURNAL = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8')) || [])[1];   // 매매일지 웹 앱 주소
// 매매일지 웹 앱에 요청 하나(주소는 journal.html에서, 키는 환경 변수에서 — 찍지 않음). 일지·알림 도구 다섯이 같이 씀
async function journalPost(body) {
  const k = process.env.KIWOOM_NOTIFY_KEY; if (!k) throw new Error('환경 변수 KIWOOM_NOTIFY_KEY 가 없어요(Apps Script 스크립트 속성 MY_KEY 와 같은 값).');
  const r = await fetch(JOURNAL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k, ...body }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('Apps Script 응답이 JSON이 아니에요: ' + t.slice(0, 120)); }
}
module.exports = { call, getToken, num, BASE, usQuote, journalPost, JOURNAL };
