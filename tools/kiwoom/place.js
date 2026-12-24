// 구매 계획(plan.js가 저장한 ~/.kiwoom_plan.json)을 미국 '예약 매수'(ust21200)로 넣기.
// 언제: 이달 구매 계획을 예약 매수로 넣을 때(자동 주문은 멈춤, notes/06) · 쓰는 법: 아래 · 통과 기준: 종목마다 접수 번호
//   node tools/kiwoom/place.js                 시험 모드: 어떤 주문을 넣을지 보여 주기만 함(아무것도 안 보냄)
//   node tools/kiwoom/place.js --send          실제로 예약 매수를 넣음(확인 입력 1번)
//   옵션: --type loc|limit|market (기본 loc = 종가 지정가) · --slip 2 (지정가 = 계획 가격 × (1+2%), 기본 2) · --yes (확인 건너뛰기) · --force (계획이 오래돼도 진행) · --only BRK,FAST (이 티커만)
// 안전장치: 계획이 12시간보다 오래되면 거부 · 같은 날 같은 종목을 이미 넣었으면 건너뜀(이미 있는 미취소 예약도 확인) · 종목당 금액 상한 = 계획 금액의 110%.
// 한국 종목은 아직 국내 주문 스펙을 못 봐서 건너뜀(직접 주문).
const fs = require('fs'), os = require('os'), path = require('path'), readline = require('readline');
const { call, usQuote } = require('./kw');
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }, has = k => A.includes('--' + k);
//   ★ --day : 예약이 아니라 '일반 주문'(ust20000)으로 냄. 미국 장이 열려 있는 동안(한국 시간 밤 11:30~새벽 5:50)에만 의미가 있음. 주문 뒤에는 키움이 종가(LOC)에 체결하니 PC를 꺼도 됨.
//   ★ --live: 보낼 때 키움 현재가를 다시 받아 그 가격 기준으로 지정가를 정함(계획 가격 대신). --day 와 같이 쓰는 것을 권장.
const SEND = has('send'), DAY = has('day'), LIVE = has('live'), YES = has('yes'), FORCE = has('force'), TYPE = (opt('type', 'loc') || 'loc').toLowerCase(), SLIP = +opt('slip', 2), ONLY = opt('only') ? opt('only').toUpperCase().split(',') : null;
const TRDE = { loc: '30', limit: '00', market: '03' }[TYPE];
const ask = q => new Promise(r => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, a => { rl.close(); r(a); }); });
const PLANF = path.join(os.homedir(), '.kiwoom_plan.json'), SENTF = path.join(os.homedir(), '.kiwoom_sent.json');
const kstDay = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const ymd = d => d.toISOString().slice(0, 10).replace(/-/g, '');
(async () => {
  if (!TRDE) { console.log('--type 은 loc, limit, market 중 하나예요.'); return; }
  let plan; try { plan = JSON.parse(fs.readFileSync(PLANF, 'utf8')); } catch (e) { console.log('구매 계획 파일이 없어요. 먼저 실행하세요: node tools/kiwoom/plan.js --cash 금액'); return; }
  const ageH = (Date.now() - new Date(plan.at).getTime()) / 3600e3;
  console.log(`계획: ${new Date(plan.at).toLocaleString('ko-KR')} (${ageH.toFixed(1)}시간 전) · 현금 ${Math.round(plan.cash).toLocaleString()}원 · 환율 ${plan.fx} · 매수 ${plan.buys.length}종목`);
  if (ageH > 12 && !FORCE) { console.log('계획이 12시간보다 오래됐어요. plan.js를 다시 돌려서 새로 만드세요. (그래도 쓰려면 --force)'); return; }
  // --qty BRKB=2,FAST=26,PRU=11,EW=14 : 홈페이지 추천 수량 등을 직접 지정(이 티커들만 주문, 수량은 지정한 값)
  const norm = t => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const QTY = {}; if (opt('qty')) opt('qty').split(',').forEach(p => { const [k, v] = p.split('='); if (k && +v > 0) QTY[norm(k)] = Math.floor(+v); });
  const useQty = Object.keys(QTY).length > 0;
  if (useQty) console.log('수량을 직접 지정했어요:', Object.entries(QTY).map(([k, v]) => k + ' ' + v + '주').join(', '));
  const orders = [];
  for (const b0 of plan.buys) {
    let b = b0;
    if (useQty) { const k = [norm(b0.code), norm(b0.kcode)].find(x => QTY[x]); if (!k) continue; b = { ...b0, sh: QTY[k] }; }
    if (ONLY && !ONLY.includes(String(b.code).toUpperCase()) && !ONLY.includes(String(b.kcode || '').toUpperCase())) continue;
    if (!b.us) { console.log(`- ${b.name} (한국): 이 스크립트는 미국만 넣어요 → 직접 주문하세요 (${b.sh}주)`); continue; }
    let stex = b.stex, code = b.kcode || b.code;
    if (!stex) { const q = await usQuote(b.code); if (!q) { console.log(`- ${b.name}: 거래소를 못 찾음 → 건너뜀`); continue; } stex = q.stex; code = q.code; }
    let px = b.px;
    if (LIVE) { const q = await usQuote(b.code); if (q) { px = q.px; if (Math.abs(q.px / b.px - 1) > 0.05) console.log(`  ⚠ ${b.code} 현재가 $${q.px}가 계획 가격 $${b.px}과 5% 넘게 달라요`); } else console.log(`  ⚠ ${b.code} 현재가를 못 받아 계획 가격을 써요`); }
    const limit = Math.round(px * (1 + SLIP / 100) * 100) / 100;
    orders.push({ name: b.name, code, stex, qty: b.sh, limit, px, cost: b.sh * limit });
  }
  if (!orders.length) { console.log('넣을 미국 주문이 없어요.'); return; }
  console.log(`\n[${DAY ? '일반 주문 매수' : '예약 매수'} ${SEND ? '(실제 전송)' : '(시험 모드: 안 보냄)'}${LIVE ? ' · 현재가 기준' : ''}] 방식: ${TYPE === 'loc' ? 'LOC(종가 지정가)' : TYPE === 'limit' ? '지정가' : '시장가'}${TYPE === 'market' ? '' : ' · 지정가 = 계획 가격 +' + SLIP + '%'}`);
  orders.forEach((o, i) => console.log(`${i + 1}. ${o.stex} ${o.code} (${o.name})  ${o.qty}주  ${TYPE === 'market' ? '시장가' : '$' + o.limit}  최대 ≈ $${o.cost.toFixed(2)}`));
  const totMax = orders.reduce((t, o) => t + o.cost, 0);
  console.log('합계 최대 ≈ $' + totMax.toFixed(2));
  try {                                                                    // 가진 달러와 비교(수수료 0.25% 여유 포함)
    const u = await call('/api/us/acnt', 'ust21110', {}), row = (u.j.result_list || []).find(x => x.crnc_code === 'USD') || {}, have = Number(String(row.fc_pymn_alowa || row.fc_entra || 0).replace(/[^\d.\-]/g, ''));
    const need = totMax * 1.0025;
    console.log(`필요(수수료 포함) ≈ $${need.toFixed(2)} · 키움 달러 $${have.toFixed(2)} → ${have >= need ? '여유 $' + (have - need).toFixed(2) + ' ✓' : '⚠ 부족 $' + (need - have).toFixed(2) + ' (예약이 거절될 수 있어요)'}`);
  } catch (e) {}
  if (!SEND) { console.log('\n시험 모드라 아무것도 안 보냈어요. 실제로 넣으려면 같은 명령에 --send 를 붙이세요.'); return; }
  // 이미 보낸 것·이미 있는 예약 확인
  let sent = {}; try { sent = JSON.parse(fs.readFileSync(SENTF, 'utf8')); } catch (e) {}
  const day = (DAY ? 'D' : '') + kstDay(), have = new Set();
  if (!DAY) try { const l = await call('/api/us/ordr', 'ust21205', { fr_rsrv_dt: ymd(new Date(Date.now() - 2 * 864e5)), to_rsrv_dt: ymd(new Date(Date.now() + 10 * 864e5)), rsrv_ord_tp: '0', rsrv_cncl_yn: '0', rsrv_proc_tp: '%', slby_tp: '2', base_dt_tp: '1' });
    (l.j.result_list || []).forEach(x => { if (!/^(Y|취소)/.test(String(x.rsrv_cncl_yn || ''))) have.add(String(x.stk_cd).toUpperCase()); }); } catch (e) {}
  const todo = orders.filter(o => { const dup = sent[day + ':' + o.code] || have.has(o.code.toUpperCase()); if (dup) console.log(`- ${o.code}: 이미 넣은 예약이 있어요 → 건너뜀`); return !dup; });
  if (!todo.length) { console.log('새로 넣을 주문이 없어요.'); return; }
  if (!YES && !/^(예|y)/i.test(await ask(`\n위 ${todo.length}건을 실제로 ${DAY ? '주문' : '예약'}합니다. 진행할까요? (예/y) `))) { console.log('중단했어요. 아무것도 안 보냈어요.'); return; }
  for (const o of todo) {
    let r;
    if (DAY) r = await call('/api/us/ordr', 'ust20000', { stex_tp: o.stex, stk_cd: o.code, ord_qty: String(o.qty), ord_uv: TYPE === 'market' ? '' : o.limit.toFixed(2), trde_tp: TRDE });
    else r = await call('/api/us/ordr', 'ust21200', { rsrv_ord_tp: '1', rsrv_strt_dt: '', rsrv_end_dt: '', stex_tp: o.stex, stk_cd: o.code, ord_qty: String(o.qty), ord_uv: TYPE === 'market' ? '' : o.limit.toFixed(2), trde_tp: TRDE });
    const no = DAY ? r.j.ord_no : r.j.rsrv_ord_no;
    console.log(`${o.code} ${o.qty}주 →`, r.j.return_code === 0 ? (DAY ? `주문 접수 주문번호 ${no} · 외화예수금 ${r.j.fc_entra} · 사용증거금 ${r.j.trst_prof_ch}` : `접수 예약번호 ${no} · 주문예정일 ${r.j.frcs_dt}`) : `실패 ${r.j.return_msg}`);
    if (r.j.return_code === 0) { sent[day + ':' + o.code] = { no, at: new Date().toISOString() }; fs.writeFileSync(SENTF, JSON.stringify(sent)); }
    await new Promise(z => setTimeout(z, 500));
  }
  console.log(DAY ? '\n끝났어요. 폰 앱의 주식주문 → 미체결에서 4건이 보이는지 확인하세요. 종가에 체결되면 PC를 꺼도 돼요. 취소: node tools/kiwoom/us_cancel.js 주문번호 티커' : '\n끝났어요. 폰 앱의 예약주문 → 조회/정정/취소(온주)에서 확인하세요. 취소: node tools/kiwoom/us_reserve.js --cancel 티커');
})().catch(e => console.log('실패:', e.message));
