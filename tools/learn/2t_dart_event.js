// 한국 지분 변동·자사주·무상증자·감자 공시 받기(DART 오픈API, 백테스트 전용, 묶음 96) → data/dart_ev/<종목6자리>.json
//   {c: 기업코드, at: 받은 날(YYYYMMDD), e:[{k, f: 공시일(YYYYMMDD), d: 증감 주식 수(E·M), a: 금액(원), n: 주식 수, p: 목적·방법(16자)}]}
//   k: 'E' 임원·주요주주 소유보고(elestock) · 'M' 5% 이상 대량보유 보고(majorstock)
//      'A' 자기주식 취득 결정 · 'T' 자기주식취득 신탁계약 체결 결정 · 'D' 자기주식 처분 결정 · 'F' 무상증자 결정 · 'C' 감자 결정
//   ★ API 키 필요(무료): PC 환경 변수 DART_KEY(2n_dart.js·2q_dart_issue.js와 같은 키). 키는 주소에만 쓰고 어디에도 찍지 않음.
//   ★ 종목마다 7번 요청(지분 2종은 기업 전체 목록, 결정 공시 5종은 DEV_FROM~오늘). 하루 한도(약 2만 건)에 걸리면(status 020) 멈춤 → 다음 날 다시 실행하면 이어받음.
//   ★ 이미 받은 종목은 DEV_REFRESH(기본 25)일이 지나기 전에는 건너뜀. 기업코드 목록은 data/dart/_corp.json(2n_dart.js·2q_dart_issue.js가 만듦, 없으면 직접 받음).
//   실행: node 2t_dart_event.js   (DEV_FROM=20150101, DEV_MAX=한 번에 몇 종목, DEV_WAIT=120 요청 사이 ms, DEV_CONC=3 동시 요청)
const { fs, path, DATA, sleep } = require('./common');
const { unzipFirst, parseCorp, num } = require('./2n_dart');
const KEY = process.env.DART_KEY;
const DIR = path.join(DATA, 'dart_ev');
const API = 'https://opendart.fss.or.kr/api/';
const OWN = [['E', 'elestock'], ['M', 'majorstock']];                                  // 기업코드만 받음(기간 없음)
const DEC = [['A', 'tsstkAqDecsn'], ['T', 'tsstkAqTrctrCnsDecsn'], ['D', 'tsstkDpDecsn'], ['F', 'fricDecsn'], ['C', 'crDecsn']];      // 기간(bgn_de~end_de)으로 받음
const ST = {}; const bump = k => { ST[k] = (ST[k] || 0) + 1; };
let ABORT = '';
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
async function callJ(url) {
  let wait = 1500;
  for (let t = 0; t < 6; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (r.status === 429 || r.status >= 500) { await sleep(wait); wait *= 2; continue; }
      if (!r.ok) return { status: 'HTTP' + r.status };
      return await r.json();
    } catch (e) { bump('오류 ' + String((e && e.cause && (e.cause.code || e.cause.message)) || (e && e.name) || e).slice(0, 40)); await sleep(wait); wait = Math.min(wait * 2, 30000); }
  }
  return { status: 'NETERR' };
}
const pickN = (r, ...ns) => { for (const n of ns) { const v = num(r[n]); if (v != null) return v; } return null; };
const txt = (r, ...ns) => { for (const n of ns) { const v = String(r[n] == null ? '' : r[n]).replace(/\s/g, ''); if (v && v !== '-') return v.slice(0, 16); } return ''; };
function toEvent(k, r) {                                                                 // API 한 행 → 이벤트(공시일 없으면 버림)
  const f = (k === 'E' || k === 'M') ? (+String(r.rcept_dt || '').replace(/-/g, '').slice(0, 8) || +String(r.rcept_no || '').slice(0, 8) || null) : (+String(r.rcept_no || '').slice(0, 8) || null);
  if (!f) return null;
  if (k === 'E') return { k, f, d: pickN(r, 'sp_stock_lmp_irds_cnt'), n: pickN(r, 'sp_stock_lmp_cnt'), p: txt(r, 'isu_exctv_ofcps', 'isu_main_shrholdr') };
  if (k === 'M') return { k, f, d: pickN(r, 'stkqy_irds'), n: pickN(r, 'stkqy'), p: txt(r, 'report_resn') };
  if (k === 'A') return { k, f, a: pickN(r, 'aqpln_prc_ostk', 'aqpln_prc_estk'), n: pickN(r, 'aqpln_stk_ostk', 'aqpln_stk_estk'), p: txt(r, 'aq_pp', 'aq_mth') };
  if (k === 'T') return { k, f, a: pickN(r, 'ctr_prc'), p: txt(r, 'ctr_pp') };
  if (k === 'D') return { k, f, a: pickN(r, 'dppln_prc_ostk', 'dppln_prc_estk'), n: pickN(r, 'dppln_stk_ostk', 'dppln_stk_estk'), p: txt(r, 'dp_pp') };
  if (k === 'F') return { k, f, n: pickN(r, 'nstk_ostk_cnt', 'nstk_estk_cnt'), a: pickN(r, 'nstk_ascnt_ps_ostk', 'nstk_ascnt_ps_estk') };          // 무상증자: n 신주 수, a 1주당 배정 주식 수
  if (k === 'C') return { k, f, n: pickN(r, 'crstk_ostk_cnt', 'crstk_estk_cnt'), a: pickN(r, 'cr_rt_ostk', 'cr_rt_estk'), p: txt(r, 'cr_mth', 'cr_rs') };  // 감자: a 감자 비율
  return null;
}
async function fetchList(url, k) {                                                       // → [이벤트] | undefined(멈춤)
  const j = await callJ(url);
  if (j.status === '000' && Array.isArray(j.list)) return j.list.map(r => toEvent(k, r)).filter(Boolean);
  if (j.status === '013') return [];                                                     // 조회된 데이터가 없음
  if (j.status === '020') { ABORT = '하루 요청 한도(020)에 걸림 → 내일 다시 실행하면 이어받음'; return undefined; }
  if (['010', '011', '012', '901'].includes(j.status)) { ABORT = '인증키 문제(status ' + j.status + '): DART_KEY를 확인하세요'; return undefined; }
  if (j.status === 'NETERR' || String(j.status).startsWith('HTTP')) { ABORT = '네트워크·서버 문제(' + j.status + ')라 멈춤 → 다시 실행하면 이어받음'; return undefined; }
  bump('상태 ' + j.status); return [];
}
module.exports = { toEvent };
if (require.main === module) (async () => {
  if (!KEY) { console.log('DART_KEY가 비어 있음 — 환경 변수에 넣고 다시 실행하세요.'); process.exit(0); }
  fs.mkdirSync(DIR, { recursive: true });
  const cf = path.join(DATA, 'dart', '_corp.json'); let corp = null; try { corp = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch (e) {}
  if (!corp || !Object.keys(corp).length) {
    fs.mkdirSync(path.dirname(cf), { recursive: true });
    const r = await fetch(`${API}corpCode.xml?crtfc_key=${KEY}`, { signal: AbortSignal.timeout(120000) });
    const buf = Buffer.from(await r.arrayBuffer());
    try { corp = parseCorp(unzipFirst(buf).toString('utf8')); } catch (e) { console.log('기업코드 목록을 못 읽음: ' + e.message); process.exit(0); }
    fs.writeFileSync(cf, JSON.stringify(corp));
  }
  const codes = new Set(); { const t = fs.readFileSync(path.join(DATA, 'events.csv'), 'utf8'); for (const ln of t.split('\n')) { const y = ln.slice(0, ln.indexOf(',')); if (/^\d{6}\.(KS|KQ)$/.test(y)) codes.add(y.slice(0, 6)); } }
  const FROM = process.env.DEV_FROM || '20150101', MAXN = +process.env.DEV_MAX || Infinity, WAIT = +process.env.DEV_WAIT || 120, CONC = +process.env.DEV_CONC || 3, REF = +process.env.DEV_REFRESH || 25;
  const today = new Date(Date.now() + 9 * 3600e3), TO = ymd(today), list = [...codes].sort();
  let done = 0, calls = 0, nocorp = 0, idx = 0, processed = 0, evN = 0;
  const cnt = {};
  async function work() {
    while (idx < list.length && !ABORT && processed < MAXN) {
      const sc = list[idx++], f = path.join(DIR, sc + '.json'); let M = null; try { M = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
      if (!corp[sc]) { nocorp++; continue; }
      if (M && M.at && (today - new Date(M.at.slice(0, 4) + '-' + M.at.slice(4, 6) + '-' + M.at.slice(6, 8))) / 86400e3 < REF) { done++; continue; }
      processed++;
      const e = []; let bad = false;
      for (const [k, ep] of OWN) {
        const v = await fetchList(`${API}${ep}.json?crtfc_key=${KEY}&corp_code=${corp[sc]}`, k); calls++;
        if (v === undefined) { bad = true; break; }
        e.push(...v.filter(x => x.f >= +FROM)); await sleep(WAIT);
      }
      if (!bad) for (const [k, ep] of DEC) {
        const v = await fetchList(`${API}${ep}.json?crtfc_key=${KEY}&corp_code=${corp[sc]}&bgn_de=${FROM}&end_de=${TO}`, k); calls++;
        if (v === undefined) { bad = true; break; }
        e.push(...v); await sleep(WAIT);
      }
      if (bad) break;                                                                    // 멈춤: 이 종목은 기록하지 않음(다음에 처음부터)
      const seen = new Set(), uniq = e.filter(x => { const key = x.k + x.f + '|' + (x.d ?? '') + '|' + (x.n ?? '') + '|' + (x.a ?? '') + '|' + (x.p || ''); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a, b) => a.f - b.f);
      uniq.forEach(x => { cnt[x.k] = (cnt[x.k] || 0) + 1; });
      fs.writeFileSync(f, JSON.stringify({ c: corp[sc], at: TO, e: uniq })); done++; evN += uniq.length;
      if (done % 25 === 0) process.stdout.write(`\r종목 ${done}/${list.length} · 요청 ${calls}회 · 공시 ${evN}건     `);
    }
  }
  await Promise.all(Array.from({ length: CONC }, work));
  console.log(`\nDART 지분·자사주·무상증자·감자: 종목 ${list.length}개 중 처리 ${done}, 기업코드 없음 ${nocorp}, 요청 ${calls}회, 새로 받은 공시 ${evN}건(종류별 ${JSON.stringify(cnt)})` + (ABORT ? '\n⚠ ' + ABORT : '') + ' · 상태별 ' + JSON.stringify(ST));
})();
