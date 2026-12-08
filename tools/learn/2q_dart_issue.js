// 한국 유상증자·전환사채(CB)·신주인수권부사채(BW)·교환사채(EB) 발행 결정 공시 받기(DART 오픈API, 백테스트 전용) → data/dart_iss/<종목6자리>.json
//   {c: 기업코드, at: 받은 날(YYYYMMDD), e:[{k:'R'유상증자|'C'CB|'B'BW|'X'EB, filed:공시일(접수번호 앞 8자리), m:증자방식(유상증자만), n:신주 수(유상증자만), a:사채 권면총액(사채만)}]}
//   ★ API 키 필요(무료): PC 환경 변수 DART_KEY(2n_dart.js와 같은 키). 키는 주소에만 쓰고 어디에도 찍지 않음.
//   ★ 종목마다 4번 요청(2015-01-01~오늘, 주요사항보고서 결정 공시 전체). 하루 한도(약 2만 건)에 걸리면(status 020) 멈춤 → 다음 날 다시 실행하면 이어받음.
//   ★ 이미 받은 종목은 DISS_REFRESH(기본 25)일이 지나기 전에는 건너뜀. 기업코드 목록은 2n_dart.js가 만든 data/dart/_corp.json을 씀(없으면 직접 받음).
//   실행: node 2q_dart_issue.js   (DISS_FROM=20150101, DISS_MAX=한 번에 몇 종목, DISS_WAIT=120 요청 사이 ms, DISS_CONC=3 동시 요청)
const { fs, path, DATA, sleep } = require('./common');
const { unzipFirst, parseCorp, num } = require('./2n_dart');
const KEY = process.env.DART_KEY;
const DIR = path.join(DATA, 'dart_iss'); fs.mkdirSync(DIR, { recursive: true });
const API = 'https://opendart.fss.or.kr/api/';
const KINDS = [['R', 'piicDecsn'], ['C', 'cvbdIsDecsn'], ['B', 'bdwtIsDecsn'], ['X', 'exbdIsDecsn']];
const ST = {}; const bump = k => { ST[k] = (ST[k] || 0) + 1; };
let ABORT = '';
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
async function callJ(url) {
  let wait = 1500;
  for (let t = 0; t < 6; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(40000) });
      if (r.status === 429 || r.status >= 500) { await sleep(wait); wait *= 2; continue; }
      if (!r.ok) return { status: 'HTTP' + r.status };
      return await r.json();
    } catch (e) { bump('오류 ' + String((e && e.cause && (e.cause.code || e.cause.message)) || (e && e.name) || e).slice(0, 40)); await sleep(wait); wait = Math.min(wait * 2, 30000); }
  }
  return { status: 'NETERR' };
}
const pickN = (r, ...ns) => { for (const n of ns) { const v = num(r[n]); if (v != null) return v; } return null; };
function toEvent(k, r) {
  const rc = String(r.rcept_no || ''), filed = +rc.slice(0, 8) || null; if (!filed) return null;
  if (k === 'R') return { k, filed, m: String(r.ic_mthn || '').replace(/\s/g, '').slice(0, 12), n: pickN(r, 'nstk_ostk_cnt', 'nstk_estk_cnt') };
  return { k, filed, a: pickN(r, 'bd_fta') };
}
async function fetchKind(corp, k, ep, from, to) {                // → [이벤트] | undefined(멈춤)
  const j = await callJ(`${API}${ep}.json?crtfc_key=${KEY}&corp_code=${corp}&bgn_de=${from}&end_de=${to}`);
  if (j.status === '000' && Array.isArray(j.list)) return j.list.map(r => toEvent(k, r)).filter(Boolean);
  if (j.status === '013') return [];                             // 조회된 데이터가 없음
  if (j.status === '020') { ABORT = '하루 요청 한도(020)에 걸림 → 내일 다시 실행하면 이어받음'; return undefined; }
  if (['010', '011', '012', '901'].includes(j.status)) { ABORT = '인증키 문제(status ' + j.status + '): DART_KEY를 확인하세요'; return undefined; }
  if (j.status === 'NETERR' || String(j.status).startsWith('HTTP')) { ABORT = '네트워크·서버 문제(' + j.status + ')라 멈춤 → 다시 실행하면 이어받음'; return undefined; }
  bump('상태 ' + j.status); return [];
}
module.exports = { toEvent };
if (require.main === module) (async () => {
  if (!KEY) { console.log('DART_KEY가 비어 있음 — 환경 변수에 넣고 다시 실행하세요.'); process.exit(0); }
  const cf = path.join(DATA, 'dart', '_corp.json'); let corp = null; try { corp = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch (e) {}
  if (!corp || !Object.keys(corp).length) {
    fs.mkdirSync(path.dirname(cf), { recursive: true });
    const r = await fetch(`${API}corpCode.xml?crtfc_key=${KEY}`, { signal: AbortSignal.timeout(120000) });
    const buf = Buffer.from(await r.arrayBuffer());
    try { corp = parseCorp(unzipFirst(buf).toString('utf8')); } catch (e) { console.log('기업코드 목록을 못 읽음: ' + e.message); process.exit(0); }
    fs.writeFileSync(cf, JSON.stringify(corp));
  }
  const codes = new Set(); { const txt = fs.readFileSync(path.join(DATA, 'events.csv'), 'utf8'); for (const ln of txt.split('\n')) { const y = ln.slice(0, ln.indexOf(',')); if (/^\d{6}\.(KS|KQ)$/.test(y)) codes.add(y.slice(0, 6)); } }
  const FROM = process.env.DISS_FROM || '20150101', MAXN = +process.env.DISS_MAX || Infinity, WAIT = +process.env.DISS_WAIT || 120, CONC = +process.env.DISS_CONC || 3, REF = +process.env.DISS_REFRESH || 25;
  const today = new Date(Date.now() + 9 * 3600e3), TO = ymd(today), list = [...codes].sort();
  let done = 0, calls = 0, nocorp = 0, idx = 0, processed = 0, evN = 0;
  async function work() {
    while (idx < list.length && !ABORT && processed < MAXN) {
      const sc = list[idx++], f = path.join(DIR, sc + '.json'); let M = null; try { M = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
      if (!corp[sc]) { nocorp++; continue; }
      if (M && M.at && (today - new Date(M.at.slice(0, 4) + '-' + M.at.slice(4, 6) + '-' + M.at.slice(6, 8))) / 86400e3 < REF) { done++; continue; }
      processed++;
      const e = []; let bad = false;
      for (const [k, ep] of KINDS) {
        const v = await fetchKind(corp[sc], k, ep, FROM, TO); calls++;
        if (v === undefined) { bad = true; break; }
        e.push(...v); await sleep(WAIT);
      }
      if (bad) break;                                           // 멈춤: 이 종목은 기록하지 않음(다음에 처음부터)
      const seen = new Set(), uniq = e.filter(x => { const key = x.k + x.filed + (x.n || x.a || ''); if (seen.has(key)) return false; seen.add(key); return true; }).sort((a, b) => a.filed - b.filed);
      fs.writeFileSync(f, JSON.stringify({ c: corp[sc], at: TO, e: uniq })); done++; evN += uniq.length;
      if (done % 25 === 0) process.stdout.write(`\r종목 ${done}/${list.length} · 요청 ${calls}회 · 공시 ${evN}건     `);
    }
  }
  await Promise.all(Array.from({ length: CONC }, work));
  console.log(`\nDART 증자·사채: 종목 ${list.length}개 중 처리 ${done}, 기업코드 없음 ${nocorp}, 요청 ${calls}회, 새로 받은 공시 ${evN}건` + (ABORT ? '\n⚠ ' + ABORT : '') + ' · 상태별 ' + JSON.stringify(ST));
})();
