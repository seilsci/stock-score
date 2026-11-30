// 키움 체결 내역(미국 ust21150 · 한국 kt00007)을 읽어 '내 일지'(Apps Script 시트 '내일지')에 합쳐 넣기.
//   node tools/kiwoom/sync_trades.js                  시험 모드: 새로 들어갈 체결만 보여 줌(저장 안 함)
//   node tools/kiwoom/sync_trades.js --apply          실제로 시트에 저장 → 내 일지 페이지를 열면 자동으로 합쳐져 보임
//   옵션: --days 3(오늘 포함 며칠 전까지, 기본 3) · --date 20261201(그 날짜만)
// 같은 체결이 두 번 들어가지 않게 id를 주문번호로 정함. 일지에서 지운 체결(del)은 다시 넣지 않음. 필요: KIWOOM_NOTIFY_KEY(= Apps Script MY_KEY).
// 날짜: 미국은 조회 기준일(한국 시간, 애프터마켓 종료 후 바뀜) = 미국 거래일, 한국은 주문일.
const fs = require('fs'), os = require('os'), path = require('path');
const { call, num } = require('./kw');
const A = process.argv.slice(2), opt = (k, d) => { const i = A.indexOf('--' + k); return i >= 0 ? A[i + 1] : d; }, has = k => A.includes('--' + k);
const APPLY = has('apply'), DAYS = +opt('days', 3), ONEDATE = opt('date');
const root = path.join(__dirname, '..', '..');
const API = (/var API='([^']+)'/.exec(fs.readFileSync(path.join(root, 'journal.html'), 'utf8')) || [])[1];
const costs = JSON.parse(fs.readFileSync(path.join(root, 'tools/learn/costs.json'), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arrOf = j => { for (const k of Object.keys(j)) if (Array.isArray(j[k])) return j[k]; return []; };      // 스펙 예시에 result_lsit 같은 오타가 있어 이름을 가리지 않고 첫 목록을 씀
const isEtf = n => /ETF|KODEX|TIGER|KBSTAR|ARIRANG|HANARO|SOL |ACE |RISE|PLUS|KOSEF|TIMEFOLIO/i.test(n || '');
const krTaxY = Y => { const t = costs.kr.sell_tax, nm = x => x < 10000 ? x * 100 + 1 : x, yy = Y < 10000 ? Y * 100 + 12 : Y; let v = 0; Object.keys(t).map(Number).sort((a, b) => nm(a) - nm(b)).forEach(y => { if (nm(y) <= yy) v = t[y]; }); return v; };
const dashed = d => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8);
const kstDate = off => new Date(Date.now() + 9 * 3600e3 - off * 864e5).toISOString().slice(0, 10).replace(/-/g, '');
async function post(body) {
  const k = process.env.KIWOOM_NOTIFY_KEY; if (!k) throw new Error('환경 변수 KIWOOM_NOTIFY_KEY 가 없어요(Apps Script 스크립트 속성 MY_KEY 와 같은 값).');
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ k, ...body }) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { throw new Error('Apps Script 응답이 JSON이 아니에요: ' + t.slice(0, 120)); }
}
let EXMAP = {}; try { const e = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.kiwoom_ex.json'), 'utf8')); Object.keys(e).forEach(site => { EXMAP[String(e[site].code).toUpperCase()] = site; }); } catch (e) {}   // 키움 티커(BRKb) → 사이트 티커(BRK B)
(async () => {
  const dates = ONEDATE ? [ONEDATE] : Array.from({ length: DAYS }, (_, i) => kstDate(i));
  let fx = 0; try { const { usQuote } = require('./kw'); } catch (e) {}
  const found = [];
  for (const d of dates) {
    // 미국
    const u = await call('/api/us/acnt', 'ust21150', { ord_dt: d, query_tp: '5', slby_tp: '0', stex_tp: '', stk_cd: '', oppo_trde_tp: '%', fr_ord_no: '' });
    if (u.j.return_code === 0) arrOf(u.j).forEach(x => { const q = num(x.cntr_qty); if (q > 0) found.push({ us: true, d, ord: String(x.ord_no), code: String(x.stk_cd), name: x.frgn_stk_nm, buy: /매수/.test(x.slby_tp_nm), qty: q, px: num(x.cntr_uv), when: x.cntr_time }); });
    else console.log(`미국 ${d}: ${u.j.return_msg || u.http}`);
    await sleep(400);
    // 한국
    const k = await call('/api/dostk/acnt', 'kt00007', { ord_dt: d, qry_tp: '4', stk_bond_tp: '1', sell_tp: '0', stk_cd: '', fr_ord_no: '', dmst_stex_tp: '%' });
    if (k.j.return_code === 0) arrOf(k.j).forEach(x => { const q = num(x.cntr_qty); if (q > 0) found.push({ us: false, d, ord: String(x.ord_no), code: String(x.stk_cd).replace(/^[A-Z]/, ''), name: x.stk_nm, buy: /매수/.test(x.io_tp_nm), qty: q, px: num(x.cntr_uv), when: x.cnfm_tm || x.ord_tm }); });
    else console.log(`한국 ${d}: ${k.j.return_msg || k.http}`);
    await sleep(1300);                                                                   // kt00007은 초당 1회
  }
  console.log(`체결 ${found.length}건 발견 (조회일 ${dates.join(', ')})`);
  if (!found.length) return;
  if (found.some(f => f.us)) { try { const q = await call('/api/us/mrkcond', 'usa20100', { stex_tp: 'ND', stk_cd: 'AAPL' }); fx = num(q.j.base_exrt); } catch (e) {} if (!(fx > 0)) fx = 1334; }
  const mk = f => {                                                                       // 키움 체결 → 일지 체결
    const id = Number((f.us ? '7' : '8') + f.d.slice(2) + String(f.ord).replace(/\D/g, '').slice(-6).padStart(6, '0'));
    const ym = +f.d.slice(0, 6), amt = f.qty * f.px * (f.us ? fx : 1);
    const fee = Math.round(amt * (f.us ? costs.us.commission + costs.us.fx_spread : costs.kr.commission));
    const tax = !f.buy && !f.us && !isEtf(f.name) ? Math.round(amt * krTaxY(ym)) : 0;
    const code = f.us ? (EXMAP[String(f.code).toUpperCase()] || String(f.code).toUpperCase()) : f.code;
    const t = { id, d: dashed(f.d), side: f.buy ? 'B' : 'S', name: f.name, code, qty: f.qty, px: f.px, cur: f.us ? 'USD' : 'KRW', fee, tax };
    if (f.us) t.fx = fx;
    return t;
  };
  const cand = found.map(mk);
  let srv = await post({ op: 'load' });
  if (!srv.ok) { console.log('시트 읽기 실패:', srv.err); return; }
  for (let attempt = 0; attempt < 3; attempt++) {
    const data = srv.data || { v: 1, trades: [], del: [] }, have = new Set((data.trades || []).map(t => t.id)), gone = new Set(data.del || []);
    const fresh = cand.filter(t => !have.has(t.id) && !gone.has(t.id));
    if (!attempt) {
      console.log(`이미 일지에 있음 ${cand.length - fresh.length}건 · 새로 넣을 것 ${fresh.length}건`);
      fresh.forEach(t => console.log(`  ${t.d} ${t.side === 'B' ? '매수' : '매도'} ${t.name} ${t.code} ${t.qty}주 × ${t.cur === 'USD' ? '$' : ''}${t.px.toLocaleString()}${t.cur === 'KRW' ? '원' : ''}  수수료 ${t.fee.toLocaleString()}원${t.tax ? ' 세금 ' + t.tax.toLocaleString() + '원' : ''}  (id ${t.id})`));
    }
    if (!fresh.length) return;
    if (!APPLY) { console.log('\n시험 모드라 저장하지 않았어요. 저장하려면 --apply 를 붙이세요.'); return; }
    const r = await post({ op: 'save', base: srv.rev, data: { ...data, trades: (data.trades || []).concat(fresh) } });
    if (r.ok) { console.log(`\n✓ 시트에 ${fresh.length}건 저장했어요. 내 일지(?x=1)를 열면 자동으로 합쳐져요.`); return; }
    if (r.err === 'conflict') { console.log('다른 기기에서 먼저 저장해서 다시 읽고 합쳐요…'); srv = { ok: true, rev: r.rev, data: r.data }; continue; }
    console.log('저장 실패:', r.err); return;
  }
})().catch(e => console.log('실패:', e.message));
