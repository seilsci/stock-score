// 한국 공매도(종목별) 키움 REST로 받기 — 백테스트 전용. KRX 로그인 필요 없음(키움 키만).
// 언제: PC에서 시험 자료가 필요할 때(prep.sh가 부름) · 쓰는 법: node tools/learn/2p_kiwoom_short.js · 통과 기준: 종목마다 _done, 달마다 모은 파일
//   TR ka10014 공매도추이요청: 종목 하나의 일별 공매도량(shrts_qty)·거래량(trde_qty). 기간을 주면 여러 쪽으로 이어서 옴.
//   → data/kiwoom_short/<종목6자리>.json {d:{YYYYMMDD:[공매도량,거래량]}, _done}  (종목별 이어받기)
//   → 끝나면 월별로 합쳐 data/krx_short/<YYYYMM>.json {d:{종목:[공매도량합,거래량합,1]}} (묶음 65가 읽는 형식 그대로)
//   실행(Git Bash, 키움 키·허용 IP 필요):
//     node tools/learn/2p_kiwoom_short.js probe        삼성전자 한 종목만 받아 응답 모양 확인(저장 안 함) ← 먼저 이것
//     node tools/learn/2p_kiwoom_short.js              전체 받기(이어받기, 막히면 멈춤) + 월별 합치기
//     node tools/learn/2p_kiwoom_short.js agg          받은 것만 월별로 다시 합치기
//   환경 변수: KS_FROM=20110101(시작일) KS_WAIT=500(요청 사이 ms) KS_MAX=종목 수 제한 KS_PATH=/api/dostk/shsa(주소 지정)
// ※ 공매도 금지 기간(2020-03~2021-05, 2023-11~2025-03)은 값이 비거나 작음. 키는 화면에 안 찍음.
const fs = require('fs'), path = require('path');
const { call, num } = require('../kiwoom/kw');
const DATA = process.env.DATA || path.join(__dirname, 'data');
const DIR = path.join(DATA, 'kiwoom_short'), OUT = path.join(DATA, 'krx_short');
const FROM = process.env.KS_FROM || '20110101', WAIT = +(process.env.KS_WAIT || 500), MAXN = +(process.env.KS_MAX || 1e9);
const PATHS = process.env.KS_PATH ? [process.env.KS_PATH] : ['/api/dostk/shsa'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const listOf = j => { for (const k of Object.keys(j || {})) if (Array.isArray(j[k])) return j[k]; return []; };
const pick = (r, ...names) => { for (const n of names) if (r[n] !== undefined) return r[n]; return undefined; };
let GOODPATH = null;
async function fetchRange(code, from, to, probe) {                    // → {rows:[{dt,sh,tot}], msg}
  const rows = []; let next = '', msg = '', pages = 0;
  for (;;) {
    let r = null;
    for (const p of (GOODPATH ? [GOODPATH] : PATHS)) {
      let t = null;
      for (let k = 0; k < 3; k++) {                                   // 일시 오류(요청 제한 등)는 잠깐 쉬고 다시
        try { t = await call(p, 'ka10014', { stk_cd: code, tm_tp: '1', strt_dt: from, end_dt: to }, next); } catch (e) { t = { j: { return_code: -1, return_msg: e.message }, http: 0 }; }
        if (t.j.return_code === 0 || listOf(t.j).length) break; await sleep(2000 * (k + 1));
      }
      if (probe) console.log(`${p} → HTTP ${t.http} return_code ${t.j.return_code} ${t.j.return_msg || ''}`);
      if (t.j.return_code === 0 || listOf(t.j).length) { r = t; GOODPATH = p; break; }
      msg = `${code} ${from}~${to} ${p}: ${t.j.return_msg || ('HTTP ' + t.http)}`;
    }
    if (!r) return { rows, msg };
    const L = listOf(r.j);
    if (probe && !pages) { console.log('응답 키:', Object.keys(r.j)); console.log('첫 줄:', JSON.stringify(L[0])); console.log('둘째 줄:', JSON.stringify(L[1])); console.log('줄 수(첫 쪽):', L.length, '· 다음 쪽 있음:', r.cont); }
    for (const x of L) {
      const dt = String(pick(x, 'dt', 'date') || '').replace(/\D/g, ''); if (dt.length !== 8) continue;
      rows.push({ dt, sh: Math.abs(num(pick(x, 'shrts_qty', 'shrts_trde_qty', 'srt_qty'))), tot: Math.abs(num(pick(x, 'trde_qty', 'acc_trde_qty'))) });
    }
    pages++; if (!r.cont || !r.next || pages > 60) break;
    if (rows.length && rows[rows.length - 1].dt <= from) break;
    next = r.next; await sleep(WAIT);
  }
  return { rows, msg };
}
// 종목마다 받은 공매도 자료를 달마다 한 파일로 모음
function aggregate() {
  fs.mkdirSync(OUT, { recursive: true });
  const M = {}; let n = 0;
  for (const f of fs.readdirSync(DIR)) {
    if (!/^\d{6}\.json$/.test(f)) continue; const code = f.slice(0, 6); let j; try { j = JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { continue; }
    n++; for (const [dt, a] of Object.entries(j.d || {})) { const ym = dt.slice(0, 6); const o = (M[ym] = M[ym] || {}); const c = (o[code] = o[code] || [0, 0, 1]); c[0] += a[0]; c[1] += a[1]; }
  }
  for (const [ym, d] of Object.entries(M)) fs.writeFileSync(path.join(OUT, ym + '.json'), JSON.stringify({ _done: 1, src: 'kiwoom ka10014', d }));
  console.log(`월별 합치기: 종목 ${n}개 → ${Object.keys(M).length}달 (${OUT})`);
}
(async () => {
  const cmd = process.argv[2];
  if (cmd === 'probe') {
    const code = process.argv[3] || '005930', to = today(), from = String(+to.slice(0, 4) - 1) + to.slice(4);
    const r = await fetchRange(code, from, to, true);
    console.log(`\n${code} ${from}~${to} 받은 줄 ${r.rows.length}` + (r.msg ? ' · ' + r.msg : ''));
    if (r.rows.length) { const a = r.rows.slice().sort((x, y) => x.dt < y.dt ? -1 : 1); console.log('가장 이른', a[0], '가장 늦은', a[a.length - 1]); const t = a.filter(x => x.tot > 0).slice(-5); console.log('최근 5일 비율:', t.map(x => x.dt + ' ' + (x.sh / x.tot * 100).toFixed(1) + '%').join(' · ')); }
    return;
  }
  fs.mkdirSync(DIR, { recursive: true });
  if (cmd === 'agg') return aggregate();
  const codes = new Set(); { const txt = fs.readFileSync(path.join(DATA, 'events.csv'), 'utf8'); for (const ln of txt.split('\n')) { const y = ln.slice(0, ln.indexOf(',')); if (/^\d{6}\.(KS|KQ)$/.test(y)) codes.add(y.slice(0, 6)); } }
  const list = [...codes].sort(), to = today(); let done = 0, got = 0, fail = 0, skip = 0;
  for (const code of list) {
    if (got >= MAXN) break;
    const f = path.join(DIR, code + '.json'); let M = null; try { M = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
    if (M && M._done === 2) { skip++; continue; }
    const r = { rows: [], msg: '' };                                   // 1년씩 나눠 받음(한 번에 긴 기간을 주면 최근 약 3년만 오는 것으로 보여서)
    for (let y = +to.slice(0, 4); y >= +FROM.slice(0, 4); y--) {
      const a = String(Math.max(+FROM, +(y + '0101'))), b = String(Math.min(+to, +(y + '1231')));   // 키움은 날짜를 문자열로 받음
      const t = await fetchRange(code, a, b, false); r.rows.push(...t.rows); if (t.msg) r.msg = t.msg; await sleep(WAIT);
    }
    if (!r.rows.length) { fail++; if (fail >= 8 && !got) { console.log('\n⚠ 연속으로 못 받았어요: ' + r.msg + '\n  먼저 node tools/learn/2p_kiwoom_short.js probe 로 확인하세요.'); break; } await sleep(WAIT); continue; }
    const d = {}; r.rows.forEach(x => { d[x.dt] = [x.sh, x.tot]; });
    fs.writeFileSync(f, JSON.stringify({ _done: 2, d })); got++; done++;
    if (got <= 3) { const ks = Object.keys(d).sort(); console.log(`${code}: ${ks.length}일 · ${ks[0]} ~ ${ks[ks.length - 1]}`); }
    if (done % 20 === 0) process.stdout.write(`\r종목 ${skip + done}/${list.length} (이번 ${got}) 실패 ${fail}   `);
    await sleep(WAIT);
  }
  console.log(`\n한국 공매도(키움): 종목 ${list.length}개 중 이미 받음 ${skip}, 이번에 받음 ${got}, 못 받음 ${fail}`);
  aggregate();
})().catch(e => { console.log('실패:', e.message); process.exit(1); });
