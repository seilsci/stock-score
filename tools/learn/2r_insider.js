// 미국 내부자 거래(SEC Form 4) 받기 — 백테스트 전용, 키 필요 없음.
//   자료: SEC '내부자 거래 일괄 파일'(분기마다 1개 zip, 2006년~): https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/<YYYY>q<N>_form345.zip
//   → data/insider/<YYYYMM>.json  {m:{티커:[매수 건수, 매수 금액($), 매도 건수, 매도 금액($), 매수한 서로 다른 내부자 수]}, mk:[시장 매수 건수, 매수 금액, 매도 건수, 매도 금액, 매수 종목 수, 매도 종목 수]}
//   ★ 달 = 공시일(FILING_DATE) 기준 → 그 달 말까지 알려진 값만 쓰는 백테스트에 맞음(거래일 기준이 아님). Form 4(공개시장 매수 P·매도 S)만, 옵션 행사·증여 등은 뺌.
//   실행: node 2r_insider.js            (INS_FROM=2011 처음 연도, 이어받기: 받은 분기는 건너뜀, 가장 최근 분기는 매번 다시 받음)
//   SEC 규칙: 초당 10건 이하·알아볼 수 있는 User-Agent(SEC_UA 환경변수로 이름·연락처, 저장소에는 넣지 말 것). zip은 압축 해제 도구 없이 직접 읽음.
const { fs, path, DATA, sleep } = require('./common');
const zlib = require('zlib');
const DIR = path.join(DATA, 'insider'); fs.mkdirSync(DIR, { recursive: true });
const UA = process.env.SEC_UA || 'stock-score-research (personal research, no commercial use)';
const FROM = +(process.env.INS_FROM || 2011);
const BASE = 'https://www.sec.gov/files/structureddata/data/insider-transactions-data-sets/';
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const ymOfDate = s => { const m = /^(\d{1,2})-([A-Z]{3})-(\d{4})$/.exec(String(s || '').trim().toUpperCase()); return m && MON[m[2]] ? +m[3] * 100 + MON[m[2]] : null; };   // '31-JAN-2024' → 202401

function unzip(buf, want) {                       // 최소 zip 읽기(중앙 디렉터리 → 필요한 파일만 inflate)
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip 끝 표식을 못 찾음');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const out = {};
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 목록 오류');
    const method = buf.readUInt16LE(p + 10), csz = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + cl;
    if (!want.includes(name)) continue;
    const lnl = buf.readUInt16LE(lo + 26), lxl = buf.readUInt16LE(lo + 28), d0 = lo + 30 + lnl + lxl, raw = buf.subarray(d0, d0 + csz);
    out[name] = method === 0 ? raw : zlib.inflateRawSync(raw);
  }
  return out;
}
function* rows(buf) {                             // TSV → 줄마다 {열이름:값}
  const txt = buf.toString('utf8'); let i = txt.indexOf('\n'); const head = txt.slice(0, i).replace(/\r$/, '').split('\t');
  while (i >= 0 && i < txt.length - 1) { const j = txt.indexOf('\n', i + 1), line = txt.slice(i + 1, j < 0 ? txt.length : j).replace(/\r$/, ''); i = j; if (!line) continue; const c = line.split('\t'), o = {}; for (let k = 0; k < head.length; k++) o[head[k]] = c[k]; yield o; }
}
function aggregate(files) {                       // → {YYYYMM: {m, mk}}
  const sub = new Map();                           // 접수번호 → {ym(공시 달), tk, type}
  for (const r of rows(files['SUBMISSION.tsv'])) { const ym = ymOfDate(r.FILING_DATE), dt = String(r.DOCUMENT_TYPE || ''); if (!ym || !/^4(\/A)?$/.test(dt)) continue; sub.set(r.ACCESSION_NUMBER, { ym, tk: String(r.ISSUERTRADINGSYMBOL || '').toUpperCase().trim().replace(/[\s.]+/g, '-'), ten: r.AFF10B5ONE === '1' || r.AFF10B5ONE === 'true' }); }
  const own = new Map(), isIns = new Map();        // 접수번호 → 내부자 번호들 / 임원·이사가 한 명이라도 있나(10% 주주·기타 법인만 낸 신고는 뺌)
  for (const r of rows(files['REPORTINGOWNER.tsv'])) { if (!sub.has(r.ACCESSION_NUMBER)) continue; const a = own.get(r.ACCESSION_NUMBER) || own.set(r.ACCESSION_NUMBER, []).get(r.ACCESSION_NUMBER); a.push(r.RPTOWNERCIK); if (/Director|Officer/.test(r.RPTOWNER_RELATIONSHIP || '')) isIns.set(r.ACCESSION_NUMBER, true); }
  const out = {}, buyers = {};                     // buyers[ym][tk] = Set(내부자)
  for (const r of rows(files['NONDERIV_TRANS.tsv'])) {
    const s = sub.get(r.ACCESSION_NUMBER); if (!s || !s.tk || s.tk === 'NONE' || !isIns.get(r.ACCESSION_NUMBER)) continue; const code = r.TRANS_CODE; if (code !== 'P' && code !== 'S') continue;
    const sh = +r.TRANS_SHARES, px = +r.TRANS_PRICEPERSHARE; if (!(sh > 0) || !(px > 0) || px > 1e5) continue; const val = sh * px; if (val > 2e8) continue;          // 가격 입력 오류(예: 258조 원어치)·비정상적으로 큰 한 건은 뺌
    const o = out[s.ym] || (out[s.ym] = { m: {}, mk: [0, 0, 0, 0, 0, 0] }), a = o.m[s.tk] || (o.m[s.tk] = [0, 0, 0, 0, 0]);
    if (code === 'P') { a[0]++; a[1] += val; o.mk[0]++; o.mk[1] += val; const b = (buyers[s.ym] = buyers[s.ym] || {})[s.tk] || (buyers[s.ym][s.tk] = new Set()); (own.get(r.ACCESSION_NUMBER) || []).forEach(x => b.add(x)); }
    else { a[2]++; a[3] += val; o.mk[2]++; o.mk[3] += val; }
  }
  for (const [ym, o] of Object.entries(out)) { let nb = 0, ns = 0; for (const [tk, a] of Object.entries(o.m)) { a[4] = buyers[ym] && buyers[ym][tk] ? buyers[ym][tk].size : 0; if (a[0] > 0) nb++; if (a[2] > 0) ns++; for (let k = 1; k <= 3; k += 2) a[k] = Math.round(a[k]); } o.mk[4] = nb; o.mk[5] = ns; o.mk[1] = Math.round(o.mk[1]); o.mk[3] = Math.round(o.mk[3]); }
  return out;
}
// SEC 자료 받기(없으면 null, 실패하면 네 번까지)
async function get(url) {
  for (let t = 0; t < 4; t++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(120000) }); if (r.status === 404) return null; if (!r.ok) throw new Error('HTTP ' + r.status); return Buffer.from(await r.arrayBuffer()); }
    catch (e) { if (t === 3) throw e; await sleep(3000 * (t + 1)); }
  }
}
(async () => {
  const now = new Date(Date.now() + 9 * 3600e3), cy = now.getUTCFullYear(), cq = Math.floor(now.getUTCMonth() / 3) + 1;
  let got = 0, skip = 0, miss = 0;
  for (let y = FROM; y <= cy; y++) for (let q = 1; q <= 4; q++) {
    if (y === cy && q > cq) break;
    const tag = `${y}q${q}`, mark = path.join(DIR, `_done_${tag}`), latest = (y === cy && q === cq) || (y === cy && q === cq - 1);
    if (fs.existsSync(mark) && !latest) { skip++; continue; }
    const buf = await get(BASE + tag + '_form345.zip');
    if (!buf) { miss++; console.log(`${tag}: 파일 없음(아직 안 올라옴)`); continue; }
    const files = unzip(buf, ['SUBMISSION.tsv', 'REPORTINGOWNER.tsv', 'NONDERIV_TRANS.tsv']);
    if (!files['SUBMISSION.tsv'] || !files['NONDERIV_TRANS.tsv']) { console.log(`${tag}: 필요한 파일이 zip에 없음`); continue; }
    const res = aggregate(files);
    for (const [ym, o] of Object.entries(res)) { o.q = tag; fs.writeFileSync(path.join(DIR, ym + '.json'), JSON.stringify(o)); }          // 공시일 기준이라 한 달은 한 분기 파일에만 들어 있음
    fs.writeFileSync(mark, new Date().toISOString()); got++;
    const ks = Object.keys(res).sort(); console.log(`${tag}: ${ks.length}달(${ks[0] || '-'}~${ks[ks.length - 1] || '-'}) · 종목 ${Object.values(res).reduce((t, o) => Math.max(t, Object.keys(o.m).length), 0)}개/달 최대`);
    await sleep(1200);
  }
  console.log(`\n내부자 거래: 새로 받음 ${got}분기, 건너뜀 ${skip}, 아직 없음 ${miss} → ${DIR}`);
})().catch(e => { console.log('실패:', e.message); process.exit(1); });
