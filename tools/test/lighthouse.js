#!/usr/bin/env node
// PageSpeed(Lighthouse 모바일, PageSpeed와 같은 설정)를 여기서 직접 재기. PageSpeed 사이트·API는 하루 한도(429)가 자주 차서 만듦(2026-12-15). 원본은 household-ledger → common_sync.py가 복사
// 통과 기준: 고치기 전보다 점수가 떨어지지 않음(±3은 흔들림)
// 언제: 사용자가 "PageSpeed에서 고칠 수 있는 것 고쳐줘" 할 때, 화면 속도·접근성(글자 대비·크기)을 고치기 전·후
// 쓰는 법: node tools/test/lighthouse.js [--n=3] [--old=<커밋>] <쪽 …>
//   쪽 = 이 저장소의 파일(index.html, docs/index.html …: 올리기 전 것을 GitHub Pages처럼 압축·캐시해 띄워 잼) 또는 전체 주소(https://seilsci.github.io/household/ …)
//   --n = 몇 번 재서 평균(기본 1, 점수가 ±3씩 흔들리므로 전·후 비교는 3), --old = 그 커밋의 파일도 같은 조건으로 재서 나란히(예: --old=origin/main)
// 찍는 것: 점수 4개(성능은 번마다), FCP·LCP·TBT·CLS·SI, 가장 늦게 그려진 큰 요소(LCP), 감점 항목(나쁜 순 12개). 전체 JSON은 $LH_DIR(기본 <임시>/lh)
// 환경 탓(실제 문제 아님): 방문 집계(cloud.umami.is)가 막혀 errors-in-console 0점. 검색(SEO) 50~60은 일부러(noindex)
const { execFile, execFileSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), { web } = require('./page');
const A = process.argv.slice(2), opt = k => { const i = A.findIndex(a => a.startsWith('--' + k + '=')); return i < 0 ? '' : A.splice(i, 1)[0].slice(k.length + 3); }, N = +opt('n') || 1, OLD = opt('old');
const ROOT = path.join(__dirname, '..', '..'), DIR = process.env.LH_DIR || path.join(os.tmpdir(), 'lh'), BIN = path.join(DIR, 'node_modules', '.bin', 'lighthouse');
if (!A.length || A.some(a => a.startsWith('-') || !/^https?:/.test(a) && !fs.existsSync(path.join(ROOT, a)))) { console.log('쓰는 법: node tools/test/lighthouse.js [--n=3] [--old=<커밋>] <쪽 파일이나 전체 주소 …>'); process.exit(2); }
// i번째로 재기 → 결과(못 재면 null)
const chrome = () => process.env.CHROME_PATH || (fs.existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : require('playwright').chromium.executablePath());
// Lighthouse를 한 번 돌려 결과를 읽음
const once = (url, name, i) => new Promise(z => {
  const out = path.join(DIR, name.replace(/[^A-Za-z0-9가-힣]+/g, '_') + '-' + i + '.json'); fs.rmSync(out, { force: true });
  execFile(BIN, [url, '--quiet', '--output=json', '--output-path=' + out, '--chrome-flags=--headless=new --no-sandbox'], { env: Object.assign({}, process.env, { CHROME_PATH: chrome() }), timeout: 180000 }, e => { try { z(JSON.parse(fs.readFileSync(out, 'utf8'))); } catch (x) { console.log(name + ': 못 잼 — ' + String(e || x).split('\n')[0]); z(null); } });
});
const mean = (R, f) => R.reduce((s, r) => s + f(r), 0) / R.length, score = (r, k) => Math.round((r.categories[k] || { score: 0 }).score * 100);
// 여러 번 잰 것의 평균을 한 화면으로
function report(name, R) {
  const cat = k => Math.round(mean(R, r => score(r, k))), num = k => mean(R, r => (r.audits[k] || {}).numericValue || 0), sec = k => (num(k) / 1000).toFixed(2) + '초', low = {}, big = [];
  console.log('\n## ' + name + '  성능 ' + R.map(r => score(r, 'performance')).join('/') + ' · 접근성 ' + cat('accessibility') + ' · 권장 ' + cat('best-practices') + ' · 검색 ' + cat('seo'));
  console.log('FCP ' + sec('first-contentful-paint') + ' · LCP ' + sec('largest-contentful-paint') + ' · TBT ' + num('total-blocking-time').toFixed(0) + 'ms · CLS ' + num('cumulative-layout-shift').toFixed(3) + ' · SI ' + sec('speed-index'));
  (function find(o) { if (o && typeof o === 'object') { if (o.snippet) big.push(o.snippet); Object.values(o).forEach(find); } })(R[0].audits['largest-contentful-paint-element']); if (big[0]) console.log('가장 큰 그림(LCP): ' + big[0].slice(0, 90));
  for (const r of R) for (const x of Object.values(r.audits)) if (x.score !== null && x.score < 0.9 && !['informative', 'notApplicable', 'manual'].includes(x.scoreDisplayMode)) low[x.id] = x;
  Object.values(low).sort((a, b) => a.score - b.score).slice(0, 12).forEach(x => console.log('- ' + x.id + ' (' + Math.round(x.score * 100) + ') ' + x.title + (x.displayValue ? ' · ' + x.displayValue : '')));
}
(async () => {
  if (!fs.existsSync(BIN)) { fs.mkdirSync(DIR, { recursive: true }); execFileSync('npm', ['i', '-s', '--no-audit', '--no-fund', 'lighthouse@12'], { cwd: DIR, stdio: 'inherit' }); }   // 처음 한 번(1분쯤)
  const sites = [['', await web(ROOT, null, { cache: 600, gzip: true })]]; let bad = 0, old;
  if (OLD) { old = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-old-')); const tar = path.join(old, 'a.tar'); execFileSync('git', ['archive', '-o', tar, OLD], { cwd: ROOT }); execFileSync('tar', ['-xf', tar, '-C', old]); sites.unshift([OLD + ' ', await web(old, null, { cache: 600, gzip: true })]); }
  // 한 번에 하나씩(동시에 재면 서로 느려져 점수가 틀림)
  for (const p of A) for (const [tag, s] of /^http/.test(p) ? [['']] : sites) { const R = []; for (let i = 0; i < N; i++) R.push(await once(s ? s.url + p : p, tag + p, i)); const ok = R.filter(Boolean); if (ok.length) report(tag + p, ok); else bad++; }
  if (old) fs.rmSync(old, { recursive: true, force: true }); console.log('\n자세한 결과: ' + DIR); process.exit(bad ? 1 : 0);
})();
