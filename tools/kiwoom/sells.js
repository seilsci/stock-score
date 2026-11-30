// 판매 판단(읽기 전용, 주문 안 나감): 보유 종목마다 '팔지/유예/계속 보유'를 사이트(journal.html planCore)와 같은 규칙으로 계산.
//   node tools/kiwoom/sells.js                      내 일지(시트)의 현재 보유 기준
//   node tools/kiwoom/sells.js --source kiwoom      키움 계좌의 실제 보유 기준(산 달은 내 일지의 체결에서 찾음)
//   옵션: --ym 202611(판단할 달, 기본: 월초 7일까지는 지난달, 그 뒤는 이번 달=실시간 가격) · --rate up|down(금리 상승 여부를 직접 지정)
// 규칙: ① 익절 트레일: 월 종가가 10이평의 2배 이상이 된 적이 있고 지금은 2배 아래 → 판매 ② 월 종가가 판매 이평(한국 6이평 · 미국 10이평) 아래: 금리 상승 중이면 바로 판매, 아니면 2개월 연속 아래일 때 판매(첫 달은 유예)
// 결과는 ~/.kiwoom_sells.json 에 저장(다음 단계의 판매 주문용). 필요: KIWOOM_NOTIFY_KEY(내 일지 읽기), 키움 키(--source kiwoom).
const fs = require('fs'), os = require('os'), path = require('path');
const { call, num } = require('./kw');
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; };
const SOURCE = opt('source', 'journal');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8')) || [])[1];
const usUrl = (q) => API + (API.includes('?') ? '&' : '?') + q;
const kst = new Date(Date.now() + 9 * 3600e3);
const prevYm = y => y % 100 === 1 ? y - 89 : y - 1, curYm = kst.getUTCFullYear() * 100 + kst.getUTCMonth() + 1;
const NOW = +opt('ym', kst.getUTCDate() <= 7 ? prevYm(curYm) : curYm), LAST = prevYm(NOW);
const ma = (cs, i, n) => { if (i < n - 1) return null; let t = 0; for (let k = i - n + 1; k <= i; k++) t += cs[k]; return t / n; };
const REASON = { tpTrail: '익절 트레일(2배 달성 뒤 하락)', 'ma10-금리인상': '판매 이평 아래 + 금리 상승 중(즉시)', 'ma10-유예만료': '판매 이평 아래가 2개월째(유예 끝)' };
async function postKey(body) {
  const k = process.env.KIWOOM_NOTIFY_KEY; if (!k) throw new Error('환경 변수 KIWOOM_NOTIFY_KEY 가 없어요(내 일지를 읽으려면 필요, Apps Script MY_KEY와 같은 값).');
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k, ...body }) });
  return JSON.parse(await r.text());
}
const myKey = t => (t.code || t.name || '').toUpperCase().replace(/\s+/g, '');
function journalPositions(trades) {                                         // journal.html myCalc와 같은 이동평균 계산: 열린 포지션(수량>0)과 처음 산 날
  const T = trades.slice().sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.id - b.id), P = {};
  T.forEach(t => {
    if (t.side === 'D') return; const k = myKey(t); if (!k) return;
    const p = P[k] || (P[k] = { key: k, name: t.name, code: t.code, qty: 0, cur: t.cur });
    if (t.name) p.name = t.name; if (t.code) p.code = t.code; p.cur = t.cur;
    if (t.side === 'B') { if (p.qty <= 1e-9) p.open = t.d; p.qty += t.qty; } else p.qty = Math.max(0, p.qty - t.qty);
  });
  return Object.values(P).filter(p => p.qty > 1e-9);
}
const yahooKeys = code => /^\d{6}$/.test(code) ? [code + '.KS', code + '.KQ'] : [String(code).toUpperCase().replace(/[\s.]+/g, '-')];
(async () => {
  const srv = await postKey({ op: 'load' });
  if (!srv.ok) throw new Error('내 일지 읽기 실패: ' + srv.err);
  const jpos = journalPositions((srv.data && srv.data.trades) || []);
  let holds = [];
  if (SOURCE === 'kiwoom') {
    const ex = {}; try { const e = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.kiwoom_ex.json'), 'utf8')); Object.keys(e).forEach(site => { ex[String(e[site].code).toUpperCase()] = site; }); } catch (e) {}
    const kr = await call('/api/dostk/acnt', 'kt00018', { qry_tp: '1', dmst_stex_tp: 'KRX' });
    (kr.j.acnt_evlt_remn_indv_tot || []).forEach(r => { if (num(r.rmnd_qty) > 0) holds.push({ us: false, code: String(r.stk_cd).replace(/^[A-Z]/, ''), kcode: String(r.stk_cd).replace(/^[A-Z]/, ''), name: r.stk_nm, sh: num(r.rmnd_qty) }); });
    const us = await call('/api/us/acnt', 'ust21070', { stex_tp: '', stk_cd: '' });
    (us.j.result_list || []).forEach(r => { if (num(r.poss_qty) > 0) holds.push({ us: true, code: ex[String(r.stk_cd).toUpperCase()] || String(r.stk_cd).toUpperCase(), kcode: r.stk_cd, name: r.frgn_stk_nm, sh: num(r.poss_qty) }); });
    holds.forEach(h => { const j = jpos.find(p => myKey({ code: h.code }) === myKey({ code: p.code })); h.buyYm = j && j.open ? +j.open.slice(0, 4) * 100 + +j.open.slice(5, 7) : null; });
  } else {
    holds = jpos.map(p => ({ us: !/^\d{6}$/.test(String(p.code || '').trim()), code: String(p.code || '').trim().toUpperCase(), kcode: String(p.code || '').trim().toUpperCase(), name: p.name || p.code, sh: p.qty, buyYm: p.open ? +p.open.slice(0, 4) * 100 + +p.open.slice(5, 7) : null }));
  }
  console.log(`판단 기준월 ${NOW} (지난달 ${LAST}) · 보유 ${holds.length}종목 · 출처 ${SOURCE === 'kiwoom' ? '키움 계좌' : '내 일지'}`);
  if (!holds.length) return;
  // 월봉(Apps Script ?hold=, 야후) 한꺼번에 받기
  const keys = [...new Set(holds.flatMap(h => yahooKeys(h.code)))].slice(0, 40);
  const bj = await (await fetch(usUrl('hold=' + encodeURIComponent(keys.join(',')) ))).json();
  const barsOf = code => { for (const k of yahooKeys(code)) { const r = (bj.rows || []).find(x => String(x['키']).toUpperCase() === k.toUpperCase()); if (r && r['차트'] && r['차트'].length > 12) { const pos = {}, cs = []; r['차트'].forEach((x, i) => { pos[x[0]] = i; cs.push(+x[4]); }); return { pos, cs, key: k }; } } return null; };
  // 금리 상승 여부(미국 국채 10년이 6개월 전 달말보다 높음 → 이평 아래 즉시 판매)
  let rateUp = opt('rate') ? opt('rate') === 'up' : null;
  if (rateUp == null) { try { const pre = await (await fetch(usUrl('pre=1'))).json(); rateUp = !!(pre.rateBack && pre.rateBack[0]); } catch (e) { rateUp = false; console.log('⚠ 금리 판단을 못 받아 "상승 아님"으로 둡니다(--rate up|down 으로 지정 가능)'); } }
  console.log('금리 상승 중:', rateUp ? '예 → 판매 이평 아래면 바로 판매' : '아니오 → 2개월 연속 아래일 때 판매');
  const out = { at: new Date().toISOString(), ym: NOW, rateUp, sells: [], watch: [], keep: [], unknown: [] };
  for (const h of holds) {
    const b = barsOf(h.code);
    if (!b) { out.unknown.push({ ...h, why: '월봉 자료 없음' }); continue; }
    const iNow = b.pos[NOW], iBuy = h.buyYm != null ? b.pos[h.buyYm] : null;
    if (iNow == null) { out.unknown.push({ ...h, why: NOW + ' 월봉이 아직 없음' }); continue; }
    if (iBuy == null) { out.unknown.push({ ...h, why: '산 달을 모름(내 일지에 체결이 없음)' }); continue; }
    const iEnd = b.pos[LAST] != null ? b.pos[LAST] : iNow - 1, nExit = h.us ? 10 : 6;
    let tp = false, gc = 0;
    for (let m = iBuy; m <= iEnd; m++) {                                       // 산 달(첫날 구매)~지난달: 익절 트레일 상태와 연속 이평 아래 개월 수 복원
      const mm = ma(b.cs, m, 10), xm = ma(b.cs, m, nExit);
      if (mm != null && b.cs[m] >= 2 * mm) tp = true;
      if (xm != null) { if (b.cs[m] < xm) gc++; else gc = 0; }
    }
    const price = b.cs[iNow], m10 = ma(b.cs, iNow, 10), xma = ma(b.cs, iNow, nExit);
    let reason = null, status = null;
    if (m10 != null) { if (price >= 2 * m10) tp = true; else if (tp) reason = 'tpTrail'; }
    if (!reason && xma != null && price < xma) { const need = rateUp ? 1 : 2; if (gc + 1 >= need) reason = rateUp ? 'ma10-금리인상' : 'ma10-유예만료'; else status = '유예'; }
    const info = { us: h.us, code: h.code, kcode: h.kcode, name: h.name, sh: h.sh, buyYm: h.buyYm, price, exitMa: xma, ma10: m10, below: xma != null ? +((price / xma - 1) * 100).toFixed(1) : null, gc };
    (reason ? out.sells.push({ ...info, reason }) : status ? out.watch.push(info) : out.keep.push(info));
  }
  const line = x => `${x.name} (${x.code}) ${x.sh}주 · 종가 ${x.us ? '$' : ''}${x.price.toLocaleString()}${x.us ? '' : '원'} · 판매 이평 ${x.exitMa ? (x.us ? '$' : '') + x.exitMa.toFixed(x.us ? 2 : 0) : '-'} (${x.below >= 0 ? '+' : ''}${x.below}%) · 산 달 ${x.buyYm}`;
  console.log('\n[판매] ' + out.sells.length + '종목'); out.sells.forEach(x => console.log('  ' + line(x) + '\n    → ' + (REASON[x.reason] || x.reason)));
  console.log('[유예 중] ' + out.watch.length + '종목 (이번 달 말에 또 이평 아래면 다음 달 판매)'); out.watch.forEach(x => console.log('  ' + line(x)));
  console.log('[계속 보유] ' + out.keep.length + '종목'); out.keep.forEach(x => console.log('  ' + line(x)));
  if (out.unknown.length) { console.log('[판단 못 함] ' + out.unknown.length + '종목'); out.unknown.forEach(x => console.log(`  ${x.name} (${x.code}): ${x.why}`)); }
  fs.writeFileSync(path.join(os.homedir(), '.kiwoom_sells.json'), JSON.stringify(out, null, 1));
  console.log('\n주문은 안 나갔어요(읽기 전용). 결과는 ~/.kiwoom_sells.json 에 저장했어요. 사이트의 "판매 추천"과 같은지 비교해 보세요.');
})().catch(e => console.log('실패:', e.message));
