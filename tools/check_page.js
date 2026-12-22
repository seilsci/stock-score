// backtest.html 일관성 점검: node tools/check_page.js  (오류 있으면 종료 코드 1)
const fs=require('fs');
const f=process.argv[2]||'backtest.html';
const s=fs.readFileSync(f,'utf8');
const err=[],warn=[];
const idx=t=>{const i=s.indexOf(t);if(i<0)err.push('구간 없음: '+t);return i};
const a=idx('</span>채택한 것<em>'),b=idx('</span>탈락한 것<em>'),c=idx('</span>기록·점검한 것<em>'),d=idx('</span>처음 보는 기간 시험');
const sec={ok:s.slice(a,b),no:s.slice(b,c),info:s.slice(c,d)};
const cards=t=>[...t.matchAll(/<div class="(bt-x[^"]*)"([^>]*)><strong><i class="bt-n">([^<]*)<\/i>/g)].map(m=>({cls:m[1],k:(m[2].match(/data-k="([^"]+)"/)||[])[1],n:m[3]}));
const C={ok:cards(sec.ok),no:cards(sec.no),info:cards(sec.info)};
// 1 상단 개수
const sub=s.match(/시험 (\d+)번[^<]*<b[^>]*>채택 (\d+)<\/b> · <b[^>]*>탈락 (\d+)<\/b> · 기록·점검 (\d+)/);
if(!sub)err.push('상단 요약 줄을 못 찾음');else{
  const [,tot,ok,no,info]=sub.map(Number);
  if(ok!==C.ok.length)err.push(`채택 개수: 상단 ${ok} ≠ 카드 ${C.ok.length}`);
  if(no!==C.no.length)err.push(`탈락 개수: 상단 ${no} ≠ 카드 ${C.no.length}`);
  if(info!==C.info.length)err.push(`기록 개수: 상단 ${info} ≠ 카드 ${C.info.length}`);
  // 2 번호 빈칸·최대
  const seen=new Set();
  [...C.ok,...C.no,...C.info].forEach(x=>{const m=x.n.match(/\d+/g)||[];if(m.length===2&&/~/.test(x.n))for(let i=+m[0];i<=+m[1];i++)seen.add(i);else m.forEach(v=>seen.add(+v));if(!m.length)err.push('번호 없는 카드: '+x.n)});
  const miss=[];for(let i=1;i<=tot;i++)if(!seen.has(i))miss.push(i);
  if(miss.length)err.push('카드가 없는 시험 번호: '+miss.join(','));
  const big=[...seen].filter(v=>v>tot);if(big.length)err.push(`상단 시험 ${tot}번보다 큰 번호: `+big.join(','));
}
// 3 채택 카드 표시
C.ok.forEach(x=>{if(!/\bok\b/.test(x.cls))err.push('채택 구간인데 ok 표시 아님: 시험 '+x.n)});
['no','info'].forEach(g=>C[g].forEach(x=>{if(/\bok\b/.test(x.cls))err.push('채택 아닌 구간에 ok 표시: 시험 '+x.n)}));
C.info.forEach(x=>{if(!/\binfo\b/.test(x.cls))warn.push('기록 구간인데 info 표시 아님: 시험 '+x.n)});
// 4 상세(data-k) 연결
const keys=[...s.matchAll(/data-k="([^"]+)"/g)].map(m=>m[1]);
if(!keys.length)err.push('상세를 여는 카드(data-k)가 하나도 없음');
const dat=s.match(/<script>[\s\S]*?<\/script>/g)||[];
const js=dat.join('\n');
[...new Set(keys)].forEach(k=>{if(!new RegExp('(^|[\\n,{ ])'+k+'\\s*:\\s*\\{\\s*t:').test(js))err.push('상세 데이터 없음: data-k='+k)});
const defd=[...js.matchAll(/(?:^|\n|[,{ ])([a-z]+\d+):\{t:/g)].map(m=>m[1]);
defd.forEach(k=>{if(!keys.includes(k))warn.push('카드 없는 상세 데이터: '+k)});
const dup=keys.filter((k,i)=>keys.indexOf(k)!==i);if(dup.length)warn.push('data-k 중복: '+[...new Set(dup)].join(','));
// 5 문구
if(/묶음\s*\d/.test(s))warn.push('본문에 "묶음 번호" 문구가 남아 있음');
if(/PC\s*묶음/.test(s))err.push('팝업에 "PC 묶음" 번호가 남아 있음');
if(/\(채택\)/.test(s)&&0)warn.push('');
// 6 그룹 안 번호 순서
for(const g of ['ok','no','info'])sec[g].split('<div class="bt-grp">').slice(1).forEach(blk=>{const ns=cards(blk).map(x=>+(x.n.match(/\d+/)||[0])[0]);for(let i=1;i<ns.length;i++)if(ns[i]<ns[i-1]){warn.push(`${g} 그룹 안 번호 순서 어긋남: ${ns[i-1]} 다음 ${ns[i]}`);break}});
// 7 스크립트 문법
dat.forEach(x=>{try{new Function(x.replace(/<\/?script>/g,''))}catch(e){err.push('스크립트 오류: '+e.message)}});
console.log(`채택 ${C.ok.length} · 탈락 ${C.no.length} · 기록 ${C.info.length} · 상세 연결 ${[...new Set(keys)].length}`);
warn.forEach(w=>console.log('주의: '+w));err.forEach(e=>console.log('오류: '+e));
console.log(err.length?`오류 ${err.length}건`:'오류 없음');
process.exit(err.length?1:0);
