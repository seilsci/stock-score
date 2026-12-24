// 구매 주문 계획 만들기(주문은 안 나감). journal.html '내 보유 기준 추천'의 구매 계산과 같은 방식.
// 언제: 이달 무엇을 몇 주 살지 셈할 때 · 쓰는 법: 아래 · 통과 기준: 매매일지의 구매 계산과 같은 주 수
//   node tools/kiwoom/plan.js --cash 8000000          쓸 수 있는 현금(원)을 직접 넣음
//   node tools/kiwoom/plan.js                         현금을 안 넣으면 키움 달러 예수금(출금가능)을 읽어 그 달러로 계산(환율은 키움 값) → 없으면 국내 주문가능금액
//   옵션: --n 4(자리 수) --fx 1480(환율, 기본은 장부 마지막 달 값) --nolive(한국 종목 시세를 키움에서 안 받고 시트 값 사용)
// 후보는 사이트 시트(Apps Script ?pre=1)의 '확인' 후보를 점수 순으로. 이미 가진 회사(키움 잔고)는 건너뜀. 결과는 ~/.kiwoom_plan.json 에도 저장(다음 단계 주문용).
const fs = require('fs'), os = require('os'), path = require('path');
const { call, num, usQuote } = require('./kw');
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }, has = k => A.includes('--' + k);
const root = path.join(__dirname, '..', '..');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(root, 'journal.html'), 'utf8')) || [])[1];
const costs = JSON.parse(fs.readFileSync(path.join(root, 'tools/learn/costs.json'), 'utf8'));
const usFee = costs.us.commission + costs.us.fx_spread, krFee = costs.kr.commission;
const coKey = (name, y) => { let n = name || ''; if (!n) return y; n = n.replace(/\s*\(.*?\)\s*/g, '').replace(/\s*(ADR|ADS)\s*$/, '').replace(/\s*(Class|클래스)\s*[A-C]\s*$/, '').replace(/\s+[A-C]$/, ''); if (/[가-힣]/.test(n)) n = n.replace(/(우선주|2우B|3우B|우B|우C|우)$/, ''); return n.trim() || y; };
const won = n => Math.round(n).toLocaleString() + '원';
function lastFx() { try { const L = JSON.parse(fs.readFileSync(path.join(root, 'tools/learn/result/ledger.json'), 'utf8')); const ks = Object.keys(L.months).sort(); return L.months[ks[ks.length - 1]].fx; } catch (e) { return 1334; } }
(async () => {
  const N = +opt('n', 4), fx = +opt('fx', lastFx());
  // 1) 현금
  let cash = opt('cash') != null ? +opt('cash') : null, src = '직접 입력', usdCash = 0;
  let held = {}, nHeld = 0;
  try {
    const b = await call('/api/dostk/acnt', 'kt00018', { qry_tp: '1', dmst_stex_tp: 'KRX' });
    if (b.j.return_code === 0) (b.j.acnt_evlt_remn_indv_tot || []).forEach(r => { held[coKey(r.stk_nm, String(r.stk_cd).replace(/^[A-Z]/, ''))] = 1; nHeld++; });
    try { const ub = await call('/api/us/acnt', 'ust21070', { stex_tp: '', stk_cd: '' });            // 미국 보유 종목도 '이미 가진 회사'에 포함
      if (ub.j.return_code === 0) (ub.j.result_list || []).forEach(r => { if (num(r.poss_qty) > 0) { held[coKey(r.frgn_stk_nm, String(r.stk_cd).toUpperCase())] = 1; nHeld++; } }); } catch (e) {}
    if (cash == null) {
      const u = await call('/api/us/acnt', 'ust21110', {});                              // 해외주식 예수금: 달러 예수금
      const row = (u.j.result_list || []).find(x => x.crnc_code === 'USD') || {};
      usdCash = Math.floor(num(row.fc_pymn_alowa || row.fc_entra) * 100) / 100;           // 보수적으로 출금가능(=실제 보유) 달러 기준
      if (usdCash > 0) { src = '키움 달러 예수금 $' + usdCash.toLocaleString(); cash = 1; }
      else { const d = await call('/api/dostk/acnt', 'kt00001', { qry_tp: '3' }); cash = num(d.j.ord_alow_amt); src = '키움 국내 주문가능금액'; }
    }
  } catch (e) { console.log('키움 조회 실패(계속 진행):', e.message); }
  if (cash == null || !(cash > 0)) { console.log('현금이 0이거나 없어요. --cash 금액 으로 넣어 주세요. 예: node tools/kiwoom/plan.js --cash 8000000'); return; }
  // 2) 후보
  const r = await fetch(API + (API.includes('?') ? '&' : '?') + 'pre=1'); const o = await r.json();
  // 신선도 점검: 시트는 매일 한 번 갱신(한국 17:05 · 미국 07:05 KST) → 실시간이 아님. 마지막 장 마감 뒤에 갱신됐는지 확인
  const kst = d => new Date(d.getTime() + 9 * 3600e3), unk = d => new Date(d.getTime() - 9 * 3600e3);
  const lastAt = (h, m) => { let t = kst(new Date()); t.setUTCHours(h, m, 0, 0); if (unk(t) > new Date()) t = new Date(t.getTime() - 864e5); while ([0, 6].includes(t.getUTCDay())) t = new Date(t.getTime() - 864e5); return unk(t); };   // 가장 최근 평일의 그 시각(KST) — 공휴일은 고려 안 함
  const expKR = lastAt(15, 40), expUS = lastAt(6, 10);
  Object.entries(o.updated || {}).forEach(([k, v]) => { const d = new Date(/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(v) ? v.replace(' ', 'T') + ':00+09:00' : v), ok = !isNaN(d), exp = /US|미국/i.test(k) ? expUS : expKR; console.log(`시트 '${k}' 갱신: ${v}` + (ok ? (d < exp ? '  ⚠ 마지막 장 마감 이후 갱신이 아니에요(오래된 값일 수 있어요)' : '  ✓ 마감 이후 갱신') : '  (시각 형식을 못 읽음)')); });
  console.log('※ 시트 값은 실시간이 아니에요. 한국 종목 가격만 키움 현재가로 바꿔 계산해요. 후보 조건(돌파·정배열) 재판정은 사이트의 \'마감 직전 모드\'가 해요.');
  const rows = (o.rows || []).filter(x => x['신호'] === '확인').sort((a, b) => (+b['점수']) - (+a['점수']));
  console.log(`현금 ${won(cash)} (${src}) · 환율 ${fx} · 후보 ${rows.length}개 · 이미 가진 종목 ${nHeld}개 · 시트 갱신 ${Object.entries(o.updated || {}).map(([k, v]) => k + ' ' + v).join(' · ') || '?'}`);
  let cands = rows.map(x => ({ code: String(x['코드']).toUpperCase(), name: x['이름'], us: x['시장'] === 'US', mkt: x['시장'], px: +x['최근종가'], score: +x['점수'], brk: x['돌파월'] }));
  // 한국 종목은 키움 현재가로 갱신(장 중이면 지금 가격)
  if (!has('nolive')) for (const c of cands) if (!c.us) { try { const q = await call('/api/dostk/stkinfo', 'ka10001', { stk_cd: c.code }); if (q.j.return_code === 0 && Math.abs(num(q.j.cur_prc)) > 0) c.px = Math.abs(num(q.j.cur_prc)); } catch (e) {} }
  // 미국 종목도 키움 현재가·환율로(--nolive 이면 시트 값). 환율은 키움이 주는 값(--fx 로 직접 지정하면 그 값)
  let fxK = null; const src2 = {};
  if (!has('nolive')) for (const c of cands) if (c.us) { try { const q = await usQuote(c.code); if (q) { c.px = q.px; c.stex = q.stex; c.kcode = q.code; src2[c.code] = '키움'; if (!fxK && q.fx > 0) fxK = q.fx; } } catch (e) {} }
  const fxU = opt('fx') ? +opt('fx') : (fxK || fx);
  if (fxK) console.log('미국 가격·환율은 키움 값(환율 ' + fxK + '). 못 찾은 종목은 시트 값을 써요.');
  if (usdCash > 0) { cash = usdCash * fxU; console.log(`달러 예수금 $${usdCash.toLocaleString()} × 환율 ${fxU} = ${won(cash)} 로 계산해요`); }
  // 3) 구매 계산 (journal.html planCore와 같음: 점수 순 · 1주도 못 사면 건너뛰고 다음 순위 · 남은 현금 ÷ min(남은 자리, 남은 후보))
  const used = {}, list = cands.filter(c => !held[coKey(c.name, c.code)]);        // 같은 회사는 '산 뒤에' 막음(비싼 쪽이 1주도 못 사서 건너뛰면 같은 회사의 싼 쪽을 살 수 있게)
  const buys = [], skipped = []; let c0 = cash, slots = N;
  for (let i = 0; i < list.length && slots > 0; i++) {
    const x = list[i]; if (used[coKey(x.name, x.code)]) continue;
    const per = c0 / Math.min(slots, list.length - i), fee = x.us ? usFee : krFee, pk = x.px * (x.us ? fxU : 1), lots = Math.floor(Math.min(per, c0) * (1 - fee) / pk);
    if (lots < 1) { skipped.push({ ...x, one: pk, per: Math.min(per, c0) }); continue; }
    const amt = lots * pk / (1 - fee); c0 -= amt; slots--; used[coKey(x.name, x.code)] = 1; buys.push({ ...x, sh: lots, amt, fee: amt * fee, pk });
  }
  console.log('\n[구매 계획] ' + buys.length + '종목 (주문은 안 나가요)');
  buys.forEach((b, i) => console.log(`${i + 1}. ${b.name}${b.us ? ' (미국)' : ''}  ${b.code}  ${b.sh}주 × ${b.us ? '$' + b.px.toLocaleString() : won(b.px)}${b.us ? ' (1주 ≈ ' + won(b.pk) + ')' : ''}  ≈ ${won(b.amt)}  수수료 ${won(b.fee)}  점수 ${b.score}`));
  if (skipped.length) { console.log('\n[1주도 못 사서 건너뜀]'); skipped.forEach(s => console.log(`  ${s.name}  1주 ${won(s.one)} > 배정액 ${won(s.per)}`)); }
  console.log('\n합계 ' + won(cash - c0) + ' 사용 · 남는 현금 ' + won(c0));
  fs.writeFileSync(path.join(os.homedir(), '.kiwoom_plan.json'), JSON.stringify({ at: new Date().toISOString(), cash, fx: fxU, buys: buys.map(b => ({ code: b.code, kcode: b.kcode, stex: b.stex, name: b.name, us: b.us, mkt: b.mkt, sh: b.sh, px: b.px })) }, null, 1));
  console.log('주의: 시트 후보는 월 중에는 잠정이에요. 구매는 월말 확정 후보로 다시 돌려서 확인하세요. ');
})().catch(e => console.log('실패:', e.message));
