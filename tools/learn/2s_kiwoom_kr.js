// 키움으로 한국 종목의 대차잔고(ka20068)·신용잔고율(ka10013)·프로그램매매(ka90013, /api/dostk/mrkcond) 받기 — 백테스트 전용(읽기만, 주문 없음). 키움 키·허용 IP 필요(PC).
// 언제: PC에서 시험 자료가 필요할 때(prep.sh가 부름) · 쓰는 법: node 2s_kiwoom_kr.js [test] · 통과 기준: test에서 삼성전자 값이 나옴
//   받는 범위: 백테스트에서 실제로 후보였던 (종목, 확인 달)만 — ad9.js가 실행될 때마다 data/kr_cand_pairs.txt('종목6자리|YYYYMM')를 만들어 두므로, 시험 묶음(예: 64)을 한 번 돌린 뒤에 실행해야 함.
//   각 쌍마다: 대차 = 확인 달 3개월 전 1일 ~ 확인 달 말까지 한 번(약 84거래일 < 한 쪽 100줄), 신용 = 확인 달 말일 기준 한 번(뒤로 100거래일). 확인 달과 3개월 전 달의 '그달 마지막 거래일' 값을 저장.
//   → data/kiwoom_kr/<종목>.json  {s:{YYYYMM:[대차잔고 수량, 대차잔고 금액]}, c:{YYYYMM:[신용잔고 수량, 신용잔고율%, 신용공여율%]}}   (이어받기: 이미 있는 쌍은 건너뜀)
//   프로그램매매 = 확인 달·3개월 전 달의 '그달 프로그램 순매수 금액 합(원)'과 '그달 거래대금 합(현재가×거래량, 원)'  → p:{YYYYMM:[순매수 합, 거래대금 합, 거래일 수]}
//   실행: node 2s_kiwoom_kr.js          전체(이어받기)   |   node 2s_kiwoom_kr.js test   삼성전자 한 건만 받아 값을 보여 줌(저장 안 함)
//   KS_WAIT=400(요청 사이 ms) · KS_MAX=쌍 수 제한
const { fs, path, DATA, sleep } = require('./common');
const { call, num } = require('../kiwoom/kw');
const DIR = path.join(DATA, 'kiwoom_kr'); fs.mkdirSync(DIR, { recursive: true });
const WAIT = +(process.env.KS_WAIT || 400), MAXN = +(process.env.KS_MAX || 1e9);
const prevYm = (ym, n) => { let y = Math.floor(ym / 100), m = ym % 100 - n; while (m < 1) { m += 12; y--; } return y * 100 + m; };
const lastDay = ym => new Date(Math.floor(ym / 100), ym % 100, 0).getDate();
const ymd = (ym, d) => String(ym * 100 + d);
const listOf = j => { for (const k of Object.keys(j || {})) if (Array.isArray(j[k])) return j[k]; return []; };
// 키움에 묻기. 횟수 제한에 걸리면 쉬었다 네 번까지
async function req(p, id, body) {
  for (let t = 0; t < 4; t++) {
    try { const r = await call(p, id, body); if (r.j.return_code === 0) return r.j; if (/요청|제한|초과/.test(r.j.return_msg || '')) { await sleep(2500 * (t + 1)); continue; } return r.j; }
    catch (e) { if (t === 3) throw e; await sleep(2000 * (t + 1)); }
  }
}
function lastOfMonth(rows, ym, pick) {                    // 목록(최신이 위) 중 그달의 가장 늦은 거래일 줄 → pick(줄)
  let best = null; for (const r of rows) { const d = String(r.dt || ''); if (d.slice(0, 6) !== String(ym)) continue; if (!best || d > best.dt) best = r; }
  return best ? pick(best) : null;
}
async function fetchProg(code, ym) {                      // ka90013: 날짜 기준 뒤로 줄이 옴(최신이 위). 그달 줄을 모아 순매수 금액(백만원→원)·거래대금(현재가×거래량) 합
  const m0 = prevYm(ym, 3), j = await req('/api/dostk/mrkcond', 'ka90013', { amt_qty_tp: '1', stk_cd: code, date: ymd(ym, lastDay(ym)) }), L = listOf(j), p = {};
  [ym, m0].forEach(k => { let net = 0, val = 0, n = 0; for (const r of L) { if (String(r.dt || '').slice(0, 6) !== String(k)) continue; net += num(r.prm_netprps_amt) * 1e6; val += Math.abs(num(r.cur_prc)) * num(r.trde_qty); n++; } if (n) p[k] = [Math.round(net), Math.round(val), n]; });
  return { p, n: L.length, msg: j && j.return_msg };
}
// 한 종목·한 달의 대차와 신용 자료를 같이 받음
async function fetchPair(code, ym) {
  const m0 = prevYm(ym, 3), out = { s: {}, c: {} }, notes = [];
  const a = await req('/api/dostk/slb', 'ka20068', { stk_cd: code, strt_dt: ymd(m0, 1), end_dt: ymd(ym, lastDay(ym)), all_tp: '0' });
  const A = listOf(a); if (A.length >= 100) notes.push('대차 100줄(잘렸을 수 있음)');
  [ym, m0].forEach(k => { const v = lastOfMonth(A, k, r => [num(r.rmnd), num(r.remn_amt)]); if (v) out.s[k] = v; });
  await sleep(WAIT);
  const b = await req('/api/dostk/stkinfo', 'ka10013', { stk_cd: code, dt: ymd(ym, lastDay(ym)), qry_tp: '1' });
  const B = listOf(b);
  [ym, m0].forEach(k => { const v = lastOfMonth(B, k, r => [num(r.remn), num(r.remn_rt), num(r.shr_rt)]); if (v) out.c[k] = v; });
  return { out, notes, n: [A.length, B.length], msg: [a && a.return_msg, b && b.return_msg] };
}
(async () => {
  if (process.argv[2] === 'test') {
    const r = await fetchPair('005930', 202006);
    const g = await fetchProg('005930', 202006); console.log('프로그램매매 줄 수 ' + g.n + ' · [순매수 합(원), 거래대금 합(원), 거래일]:', JSON.stringify(g.p), g.msg || '');
    console.log('삼성전자 2020-06 (3개월 전 2020-03 포함)\n  대차 줄 수 ' + r.n[0] + ' · 신용 줄 수 ' + r.n[1] + '\n  대차잔고 [수량, 금액]:', JSON.stringify(r.out.s), '\n  신용 [잔고, 잔고율%, 공여율%]:', JSON.stringify(r.out.c), '\n  ', r.notes.join(' / '), r.msg.join(' | ')); return;
  }
  const pf = path.join(DATA, 'kr_cand_pairs.txt');
  if (!fs.existsSync(pf)) { console.log('data/kr_cand_pairs.txt 가 없어요. 먼저 시험 묶음(예: stock_exp.bat의 64)을 한 번 돌리면 만들어져요.'); return; }
  const pairs = fs.readFileSync(pf, 'utf8').split('\n').filter(Boolean).map(l => l.split('|')).map(([c, y]) => [c, +y]);
  const byCode = new Map(); pairs.forEach(([c, y]) => { if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(y); });
  let done = 0, skip = 0, fail = 0, trunc = 0, total = pairs.length;
  for (const [code, yms] of [...byCode].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
    const f = path.join(DIR, code + '.json'); let M = { s: {}, c: {} }; try { M = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
    M.s = M.s || {}; M.c = M.c || {}; M.d = M.d || {}; let dirty = false;
    for (const ym of yms.sort()) {
      if (M.d[ym]) { skip++; continue; }                                      // 이 쌍은 이미 받음(자료가 없던 달도 '받음'으로 표시해 다시 안 부름)
      if (done >= MAXN) break;
      let r; try { r = await fetchPair(code, ym); } catch (e) { fail++; if (fail >= 15 && !done) { console.log('\n⚠ 연속으로 실패: ' + e.message); process.exit(1); } await sleep(1500); continue; }
      Object.assign(M.s, r.out.s); Object.assign(M.c, r.out.c); M.d[ym] = 1; dirty = true; done++; if (r.notes.length) trunc++;
      if (done % 50 === 0) process.stdout.write(`\r받음 ${done} · 건너뜀 ${skip} / 전체 ${total}쌍 · 실패 ${fail}   `);
      await sleep(WAIT);
    }
    if (dirty) fs.writeFileSync(f, JSON.stringify(M));
    if (done >= MAXN) break;
  }
  // 2단계: 프로그램매매(ka90013) — 1단계에서 이미 받은 쌍도 따로 이어받기(표시 dp)
  let pd = 0, pskip = 0, pfail = 0;
  for (const [code, yms] of [...byCode].sort((a, b) => a[0] < b[0] ? -1 : 1)) {
    const f = path.join(DIR, code + '.json'); let M = { s: {}, c: {}, d: {} }; try { M = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) {}
    M.p = M.p || {}; M.dp = M.dp || {}; let dirty = false;
    for (const ym of yms.sort()) {
      if (M.dp[ym]) { pskip++; continue; } if (pd >= MAXN) break;
      let r; try { r = await fetchProg(code, ym); } catch (e) { pfail++; if (pfail >= 15 && !pd) { console.log('\n⚠ 프로그램매매 연속 실패: ' + e.message); break; } await sleep(1500); continue; }
      Object.assign(M.p, r.p); M.dp[ym] = 1; dirty = true; pd++; if (pd % 50 === 0) process.stdout.write(`\r프로그램매매 받음 ${pd} · 건너뜀 ${pskip} / ${total}쌍 · 실패 ${pfail}   `);
      await sleep(WAIT);
    }
    if (dirty) fs.writeFileSync(f, JSON.stringify(M));
    if (pd >= MAXN) break;
  }
  console.log(`\n프로그램매매: 이번에 받음 ${pd}, 이미 있음 ${pskip}, 실패 ${pfail}`);
  console.log(`\n키움 한국 대차·신용: 쌍 ${total}개 중 이번에 받음 ${done}, 이미 있음 ${skip}, 실패 ${fail}, 대차 100줄(잘림 가능) ${trunc} → ${DIR}`);
})().catch(e => { console.log('실패:', e.message); process.exit(1); });
