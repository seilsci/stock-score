// 결과 파일에서 시험마다 '기준 A'(A 지금) 전체 연평균을 모아 같은 기준인지 점검: node baseline_check.js [result/exp_result.txt]
// 언제: 시험 결과가 온 뒤 · 쓰는 법: 위 줄 · 통과 기준: 모든 시험의 '기준 A'가 같음
const fs=require('fs');const f=process.argv[2]||__dirname+'/result/exp_result.txt';
const t=fs.readFileSync(f,'utf8').split('\n');
let cur=null,fp='(지문 없음)';const rows=[];
for(const l of t){
  let m=l.match(/^################ 자료 지문 · (.*)$/);if(m){fp=m[1];continue}
  m=l.match(/^=+ 시험 (r?\d+)번/);if(m){cur=m[1];continue}
  m=l.match(/^(A 지금[^\s]*.*?)\s+(\d+)\s+[\d.]+\s+\d+%\s+[+-][\d.]+%\s+[+-][\d.]+%\s+([+-][\d.]+)%/);   // 거래 통계 표: 연평균 열
  if(m&&cur)rows.push({cur,fp,v:+m[3]});
  m=l.match(/^(A 지금[^\n]*?)\s+([+-][\d.]+)%\s+([+-][\d.]+)%\s+([+-][\d.]+)%\s+([+-][\d.]+)%/);       // 결과 표: 전체 열
  if(m&&cur)rows.push({cur,fp,v:+m[2]});
}
const by={};rows.forEach(r=>{(by[r.cur]=by[r.cur]||{fp:r.fp,v:[]}).v.push(r.v)});
const ks=Object.keys(by);if(!ks.length){console.log('기준 줄을 못 찾음');process.exit(0)}
const mode=a=>{const c={};a.forEach(x=>c[x]=(c[x]||0)+1);return +Object.entries(c).sort((a,b)=>b[1]-a[1])[0][0]};
const all=[].concat(...ks.map(k=>by[k].v));const M=mode(all.map(x=>Math.round(x*10)/10));
console.log(`가장 많은 기준값 ${M>0?'+':''}${M}% (소수 첫째 자리)`);
console.log('시험 | 기준 연평균 | 지문 | 판정');
ks.forEach(k=>{const v=mode(by[k].v.map(x=>Math.round(x*10)/10));console.log(`${k} | ${v>0?'+':''}${v}% | ${by[k].fp.slice(0,40)} | ${Math.abs(v-M)<0.15?'같음':'다름 → 다시 돌릴 대상'}`)});
