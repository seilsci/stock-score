// 화면 무작위 시험의 공통 틀: 난수 · 저장이 어긋나게 하는 것 · 시드 여러 개 돌리기 (screen_rand.js 가계부, todo_rand.js 할 일)
// 언제 썼나: 2026-12-29 가계부 시험을 할 일에도 만들며 같은 부분을 뺌(사용자 "다해")
// 쓰는 법: const { rng, faults, main } = require('./rand_run'); … main(run) — run(시드, did 한 일 글들, bad 어긋난 것들)
// 부르는 쪽이 받는 것: 인자 [시드 수(기본 8)] [첫 시드(기본 1)], V=1 한 일 모두 보기, EACH=1 시드마다 한 줄, ROUNDS=묶음 수(기본 10)
const nap = ms => new Promise(z => setTimeout(z, ms)), ROUNDS = +process.env.ROUNDS || 10, V = !!process.env.V;
// 시드에서 난수(0~1)를 차례로 내는 함수(같은 시드면 늘 같음)
const rng = s => () => ((s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0), ((s ^ s >>> 14) >>> 0) / 4294967296);
// 저장이 어긋나게: n이 1이면 다음 저장 하나가 how대로(lost 적히고 답만 끊김 · cut 못 보냄 · err 거절). cut은 page.js openPage에 줌. reads = 읽기만 하는 함수들(건드리지 않음)
const faults = reads => { const f = { how: '', n: 0 }; f.cut = new Proxy({}, { get: (t, fn) => { if (typeof fn !== 'string' || reads.test(fn) || !f.n || !/^[a-z]/.test(fn)) return undefined; f.n--; return f.how; } }); return f; };
// 시드 하나를 1분 안에: 넘으면 화면이나 시험이 멈춘 것이라 걸린 것으로 봄
async function timed(run, seed) { const did = [], bad = [], t = Date.now(); if (await Promise.race([run(seed, did, bad), nap(6e4).then(() => 1)])) bad.push('1분이 지나도 안 끝남'); if (process.env.EACH) console.log((bad.length ? '✖ ' : '✔ ') + seed + ' ' + ((Date.now() - t) / 1000).toFixed(0) + '초'); return { seed, bad, did }; }
// 시드들을 넷씩 함께(브라우저가 무거움) 돌리고, 어긋난 시드와 그 앞에 한 일을 보임
async function main(run) {
  const N = +process.argv[2] || 8, FROM = +process.argv[3] || 1, t0 = Date.now(), L = Array.from({ length: N }, (_, i) => FROM + i), out = []; await Promise.all([0, 1, 2, 3].map(async () => { while (L.length) out.push(await timed(run, L.shift())); }));
  const B = out.filter(o => o.bad.length).sort((a, b) => a.seed - b.seed); B.slice(0, 5).forEach(o => { console.log('✖ 시드 ' + o.seed + ' — ' + o.bad[0]); o.did.slice(-7).forEach(d => console.log('     ' + d)); });
  console.log(B.length ? '✖ ' + B.length + '/' + N + ' 시드가 어긋남 (' + B.map(o => o.seed).join(' ') + ')' : '모두 통과 (시드 ' + N + '개 × ' + ROUNDS + '묶음, ' + ((Date.now() - t0) / 1000).toFixed(1) + '초)'); process.exit(B.length ? 1 : 0);
}
// 답이 늦게 오는 것: 셋에 하나는 0.05~0.4초(받는 도중에 저장이 끼는 것을 보려고). page.js openPage의 delay에 줌
const slow = r => new Proxy({}, { get: (t, fn) => typeof fn === 'string' && r() < .33 ? 50 + Math.floor(r() * 350) : 0 });
module.exports = { rng, faults, slow, main, ROUNDS, V };
