// 키움 REST 자료 TR 점검(백테스트용 새 자료 후보): 응답 모양(키 이름·첫 줄·기간)을 한꺼번에 확인. 저장은 data/kiwoom_probe.txt 에만, 주문은 안 나감.
// 언제: 키움에 새로 받을 자료가 있는지 살필 때 한 번 · 쓰는 법: 아래 · 통과 기준: kiwoom_probe.txt에 자료마다 첫 줄
//   node tools/learn/2q_kiwoom_probe.js           아래 후보 전부 시험
//   node tools/learn/2q_kiwoom_probe.js ka20068   그 TR만
// 요청 본문(경로·필드 이름)은 공개 자료와 기억에 근거한 추측이라 맞지 않을 수 있음 → 실패하면 return_msg에 "어떤 파라미터가 틀렸는지" 나오니 그 줄을 보면 고칠 수 있음.
const fs = require('fs'), path = require('path');
const { call } = require('../kiwoom/kw');
const DATA = process.env.DATA || path.join(__dirname, 'data'); fs.mkdirSync(DATA, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const listOf = j => { for (const k of Object.keys(j || {})) if (Array.isArray(j[k])) return [k, j[k]]; return [null, []]; };
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
const OLD = '20150105';
const S = '005930';
// [표시이름, api-id, [경로 후보...], [본문 후보...]]
const CASES = [
  ['대차거래추이(종목별)', 'ka20068', ['/api/dostk/slb'], [
    { stk_cd: S, strt_dt: '20261001', end_dt: TODAY, all_tp: '0' },
    { stk_cd: S, strt_dt: '20261001', end_dt: TODAY, all_tp: '1' },
    { stk_cd: S, strt_dt: OLD, end_dt: '20151231', all_tp: '0' }]],                // 옛 자료가 있는지(2015년)
  ['신용매매동향', 'ka10013', ['/api/dostk/stkinfo', '/api/dostk/crdordr'], [
    { stk_cd: S, dt: TODAY, qry_tp: '1' }, { stk_cd: S, dt: TODAY, qry_tp: '2' }, { stk_cd: S, dt: '20151231', qry_tp: '1' }]],
  ['외국인 종목별 매매동향', 'ka10008', ['/api/dostk/frgnistt', '/api/dostk/stkinfo'], [{ stk_cd: S }]],
  ['종목별 투자자·기관별', 'ka10059', ['/api/dostk/stkinfo'], [
    { dt: TODAY, stk_cd: S, amt_qty_tp: '1', trde_tp: '0', unit_tp: '1000' }, { dt: '20151231', stk_cd: S, amt_qty_tp: '1', trde_tp: '0', unit_tp: '1000' }]],
  ['종목일별 프로그램매매', 'ka90013', ['/api/dostk/stkinfo'], [{ amt_qty_tp: '1', stk_cd: S, date: TODAY }, { amt_qty_tp: '1', stk_cd: S, date: '20151231' }]],
];
const only = process.argv[2];
const out = [];
const log = s => { console.log(s); out.push(s); };
(async () => {
  for (const [name, id, paths, bodies] of CASES) {
    if (only && only !== id) continue;
    log(`\n=== ${name} (${id}) ===`);
    for (const body of bodies) {
      for (const p of paths) {
        let r; try { r = await call(p, id, body); } catch (e) { log(`  ${p} ${JSON.stringify(body)} → 오류 ${e.message.slice(0, 100)}`); await sleep(700); continue; }
        const [lk, L] = listOf(r.j), ok = r.j.return_code === 0;
        log(`  ${p} ${JSON.stringify(body)}\n    → HTTP ${r.http} return_code ${r.j.return_code} ${String(r.j.return_msg || '').slice(0, 120)} · 목록 ${lk || '-'} ${L.length}줄 · 다음쪽 ${r.cont}`);
        if (ok && L.length) {
          const f = L[0], l = L[L.length - 1];
          log('    첫 줄: ' + JSON.stringify(f).slice(0, 380));
          if (L.length > 1) log('    끝 줄: ' + JSON.stringify(l).slice(0, 200));
          break;
        }
        await sleep(700);
      }
      await sleep(700);
    }
  }
  fs.writeFileSync(path.join(DATA, 'kiwoom_probe.txt'), out.join('\n') + '\n');
  console.log('\n저장: ' + path.join(DATA, 'kiwoom_probe.txt'));
})().catch(e => { console.log('실패:', e.message); process.exit(1); });
