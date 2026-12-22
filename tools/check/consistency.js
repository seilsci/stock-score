// 일관성 점검 — 사이트 데이터(Apps Script API)를 읽어 서로 모순되는 목록·신호가 있는지 자동으로 확인(읽기만 함, 아무것도 바꾸지 않음).
//   실행: node tools/check/consistency.js     (Node 18+, PC의 Git Bash. 클라우드에서는 NODE_USE_ENV_PROXY=1)
//   API 주소는 journal.html에 있는 것을 읽어 씀(따로 적지 않음).
//   점검 1) 한 종목이 서로 모순되는 목록에 같이 있는지(매수 대상 ∩ 매도·유예·익절 구간·판매 이평 아래)
//   점검 2) 각 신호가 자기 정의와 맞는지(매수=돌파, 매도·유예=판매 이평 아래, 확인=가격 조건)
//   점검 3) '확인' 후보를 월봉 차트로 규칙(apps-script/signal.gs confirmInfo2_)대로 다시 계산해 시트 결과와 비교
//   ※ 차트가 있는 종목(신호가 있는 종목)만 다시 계산할 수 있음. 한국 후보는 수급 규칙(네이버 일별 투자자 매매)으로 빠졌을 수 있어 '수급 제외 가능'으로 따로 표시.
const fs = require('fs'), path = require('path');
const jh = fs.readFileSync(path.join(__dirname, '..', '..', 'journal.html'), 'utf8');
const API = (/var API\s*=\s*'([^']+)'/.exec(jh) || [])[1];
if (!API) { console.log('journal.html에서 API 주소를 못 찾음'); process.exit(1); }
const get = async u => { const r = await fetch(u, { redirect: 'follow' }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const avg = a => a.reduce((t, x) => t + x, 0) / a.length;
const isKR = r => r['시장'] !== 'US';
let warn = 0, ok = 0;
const W = (t, list) => { warn += list.length; console.log(`⚠ ${t}: ${list.length}건` + (list.length ? '\n   ' + list.slice(0, 12).join('\n   ') + (list.length > 12 ? `\n   … 외 ${list.length - 12}건` : '') : '')); };
const OK = t => { ok++; console.log('✔ ' + t); };

// 확인 후보 다시 계산(signal.gs confirmInfo2_와 같은 규칙, 점수는 빼고 조건만) → 후보면 true
function confirmRecalc(mon, kr, rateBack) {
  const n = mon.length, M = 10, c = mon.map(x => x[4]);
  const ma = (k, L) => k >= L - 1 ? avg(c.slice(k - L + 1, k + 1)) : null;
  let found = false;
  for (let b = Math.max(M, 24); b <= n - 2; b++) {
    const mb = ma(b, M), pm = ma(b - 1, M);
    if (!(c[b - 1] <= pm && c[b] > mb)) continue;
    const p0 = mon[b + 1][1]; if (!(p0 > 0)) continue;
    let tp = false, cnt = 0, alive = true, trig = false;
    for (let j = b + 1; j <= n - 1 && alive; j++) {
      const m10 = ma(j, M), p = c[j];
      if (m10 != null) {
        if (p >= 2 * m10) tp = true; else if (tp) { alive = false; break; }
        if (p < m10) { cnt++; const back = n - 1 - j; if (cnt >= (rateBack[back] ? 1 : 2)) { alive = false; break; } } else cnt = 0;
      }
      const a5 = ma(j, 5), a20 = ma(j, 20), a6 = ma(j, 6);
      if (p / p0 - 1 >= 0.1 && a5 != null && a20 != null && m10 != null && a5 > m10 && m10 > a20) { trig = j === n - 1 && !(p >= 2 * m10) && !(kr && a6 != null && p < a6); break; }
    }
    if (alive && trig) found = true;
  }
  return found;
}

(async () => {
  const t0 = Date.now();
  const [d, pre] = await Promise.all([get(API), get(API + (API.includes('?') ? '&' : '?') + 'pre=1')]);
  const rows = d.rows || [], rateBack = pre.rateBack || [];
  console.log(`데이터: 한국 ${d.updated['한국']} · 미국 ${d.updated['미국']} · 행 ${rows.length}개 · 금리 상승 중 ${d.rateUp}\n`);
  const key = r => r['시장'] + '|' + r['코드'], nm = r => `${r['이름']}(${r['시장']} ${r['코드']})`;
  const by = new Map(); rows.forEach(r => { const k = key(r); (by.get(k) || by.set(k, []).get(k)).push(r); });
  const sig = (a, s) => a.find(r => r['신호'] === s);

  // 1) 모순되는 조합
  console.log('── 1) 한 종목이 서로 모순되는 목록에 같이 있는지');
  const c1 = [], c2 = [], c3 = [], c4 = [];
  by.forEach(a => {
    const cf = sig(a, '확인'); if (!cf) return;
    const o = a.find(r => r['신호'] === '매도' || r['신호'] === '유예'); if (o) c1.push(`${nm(cf)}: 매수 대상(확인)인데 ${o['신호']}`);
    const tp = sig(a, '익절'); if (tp && tp['익절상태'] === '도달') c2.push(`${nm(cf)}: 매수 대상인데 이미 익절 2배 구간(10이평의 ${tp['배율']}배)`);
    if (tp && tp['익절상태'] === '하락') c2.push(`${nm(cf)}: 매수 대상인데 익절 하락(매도 신호)`);
    const x = cf['판매이평'], p = cf['최근종가']; if (x && p < x) c3.push(`${nm(cf)}: 종가 ${p} < 판매 이평 ${x}`);
    const m10 = cf['10이평']; if (m10 && p >= 2 * m10) c4.push(`${nm(cf)}: 종가 ${p} ≥ 10이평 ${m10}의 2배`);
  });
  (c1.length ? W('확인 후보 ∩ 매도·유예', c1) : OK('확인 후보 ∩ 매도·유예 없음'));
  (c2.length ? W('확인 후보 ∩ 익절 구간', c2) : OK('확인 후보 ∩ 익절 구간 없음'));
  (c3.length ? W('확인 후보가 판매 이평 아래', c3) : OK('확인 후보가 판매 이평 아래인 종목 없음'));
  (c4.length ? W('확인 후보가 10이평 2배 이상', c4) : OK('확인 후보가 10이평 2배 이상인 종목 없음'));
  const buyAlso = []; by.forEach(a => { const b = sig(a, '매수'); if (b && (sig(a, '매도') || sig(a, '유예'))) buyAlso.push(nm(b)); });
  (buyAlso.length ? W('매수 ∩ 매도·유예', buyAlso) : OK('매수 신호 ∩ 매도·유예 없음'));

  // 2) 신호가 자기 정의와 맞는지
  console.log('\n── 2) 각 신호가 자기 정의와 맞는지');
  const b1 = [], b2 = [], b3 = [];
  rows.forEach(r => {
    const s = r['신호'], p = r['최근종가'], m10 = r['10이평'], x = r['판매이평'];
    // API 값은 소수 2자리로 반올림돼 와서 이평과 같게 보일 수 있음 → 같으면 통과(반올림 전에는 규칙대로였을 수 있음)
    if (s === '매수' && (p < m10 || r['전달종가'] > r['전달10이평'])) b1.push(`${nm(r)}: 종가 ${p}, 10이평 ${m10}, 전달 ${r['전달종가']}/${r['전달10이평']}`);
    if ((s === '매도' || s === '유예') && x && p > x) b2.push(`${nm(r)}: ${s}인데 종가 ${p} > 판매 이평 ${x}`);
    if (s === '확인' && !(r['점수'] >= 0 && /^\d{6}$/.test(String(r['돌파월'])))) b3.push(`${nm(r)}: 돌파월·점수 이상(${r['돌파월']}/${r['점수']})`);
  });
  (b1.length ? W('매수 신호가 돌파 정의와 안 맞음', b1) : OK('매수 신호 모두 돌파 정의와 맞음'));
  (b2.length ? W('매도·유예가 판매 이평 아래가 아님', b2) : OK('매도·유예 모두 판매 이평 아래'));
  (b3.length ? W('확인 후보의 돌파월·점수 이상', b3) : OK('확인 후보의 돌파월·점수 정상'));

  // 3) 확인 후보 다시 계산
  console.log('\n── 3) 확인 후보를 월봉으로 다시 계산해 비교(차트가 있는 종목만)');
  const sheetSet = new Set(rows.filter(r => r['신호'] === '확인').map(key)), seen = new Set(), onlyRe = [], onlyRe_kr = [], onlySheet = [];
  let checked = 0;
  by.forEach((a, k) => {
    const r = a.find(x => x['차트'] && x['차트'].length > 25); if (!r) return;
    if (seen.has(k)) return; seen.add(k); checked++;
    const re = confirmRecalc(r['차트'], isKR(r), rateBack), sh = sheetSet.has(k);
    if (re && !sh) (isKR(r) ? onlyRe_kr : onlyRe).push(nm(r));
    if (!re && sh) onlySheet.push(nm(r));
  });
  console.log(`   다시 계산한 종목 ${checked}개, 시트 확인 후보 ${sheetSet.size}개`);
  (onlySheet.length ? W('시트에는 후보인데 다시 계산하면 후보가 아님(규칙 불일치 의심)', onlySheet) : OK('시트 후보는 모두 규칙대로 다시 계산해도 후보'));
  (onlyRe.length ? W('미국: 규칙상 후보인데 시트에 없음(거래대금 순위 등으로 빠졌을 수 있음)', onlyRe) : OK('미국: 규칙상 후보가 시트에서 빠진 경우 없음'));
  console.log(onlyRe_kr.length ? `ℹ 한국: 규칙상 후보인데 시트에 없음 ${onlyRe_kr.length}건 — 수급 규칙(외국인·기관 같은 방향)으로 빠졌을 가능성(경고 아님): ${onlyRe_kr.slice(0, 8).join(', ')}` : '✔ 한국: 규칙상 후보가 시트에서 빠진 경우 없음');

  console.log(`\n결과: 경고 ${warn}건 · 통과 ${ok}항목 · ${((Date.now() - t0) / 1000).toFixed(1)}초`);
  process.exit(warn ? 2 : 0);
})().catch(e => { console.log('실패:', e.message); process.exit(1); });
