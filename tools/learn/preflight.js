// 재측정 전 점검: node preflight.js  — 시험 1~103이 돌아갈 여건이 되는지(코드·이름·실행 함수·자료·키) 한 표로 확인. 정적 점검은 어디서나, 자료 점검은 PC(data/ 있는 곳)에서 의미 있음.
const fs=require('fs'),path=require('path');
const R=f=>{try{return fs.readFileSync(path.join(__dirname,f),'utf8')}catch(e){return ''}};
const ex=R('exp.sh'),ad=R('ad9.js'),ord=R('exp_order.txt').split('\n').filter(l=>/^\d+ /.test(l)).map(l=>l.split(/\s+/));
let bt=R('exp_batches.txt').trim().split(/\s+/).filter(Boolean);if(bt[0]==='prep')bt=ord.map(r=>r[0]);   // prep = 점검 전용 모드(전체 시험 대상)
const onSet=new Set([...[...ad.matchAll(/on\((\d+)\)/g)].map(m=>m[1]),...[...ad.matchAll(/\[([\d, ]+)\]\.(?:some|filter)\(on\)/g)].flatMap(m=>m[1].split(/\D+/))]);
const nameSet=new Set([...ex.matchAll(/\[(\d+)\]="/g)].map(m=>m[1]));
const special=new Set(['71','50','69','97','81','98','90','84','15','28','85','61','38','89','88','87','86']);
const old=new Set('44 45 46 47 48 62 75 76 77 78 79 80'.split(' ')),legacy=new Set('51 52 53 54 55 56 57 58 59 60'.split(' '));
const has=f=>fs.existsSync(path.join(__dirname,f));
const needs={ // 코드 → [필요 자료(파일/폴더), 키 환경변수, 설명]
 '35':[['data/krx_flow'],[], '한국 수급'],'36':[['data/krx_flow'],[],''],'37':[['data/krx_flow'],[],''],
 '64':[['data/dart'],['DART_KEY'],'DART 재무'],'94':[['data/dart_iss'],['DART_KEY'],'DART 증자·사채'],'96':[['data/dart_ev'],['DART_KEY'],'DART 지분 공시'],
 '65':[['data/krx_short'],['KIWOOM_APPKEY|KRX_COOKIE'],'한국 공매도'],'66':[[],['KIWOOM_APPKEY'],'대차잔고'],'67':[[],['KIWOOM_APPKEY'],'신용잔고'],'68':[[],['KIWOOM_APPKEY'],'프로그램매매'],
 '44':[['data_2003'],[],'옛 기간 자료'],'45':[['data_2003'],[],''],'46':[['data_2003'],[],''],'47':[['data_2003'],[],''],'62':[['data_2003'],[],''],'302':[['data_2003'],[],'채권·금 ETF 월봉(data_2003/etf)'],'304':[['data/daily'],[],'일봉(없으면 받음)'],'305':[['data/flow_daily'],[],'한국 일별 수급(없으면 받음)'],'306':[['data/krx_flow'],[],'한국 수급(없으면 지금 방식이 장부와 달라짐)'],'316':[['data/krx_flow','data/eom'],[],'한국 수급·미국 밤마다 종가(stock_learn이 받음)'],'75':[['data_2003'],[],''],'76':[['data_2003'],[],''],'77':[['data_2003'],[],''],'78':[['data_2003'],[],''],'79':[['data_2003'],[],''],'80':[['data_2003'],[],''],
 '16':[['data/daily'],[],'일봉(없으면 받음)'],'17':[['data/short'],[],'FINRA 공매도(없으면 받음)'],'72':[['data/insider'],[],'내부자 거래(없으면 받음)'],
 '82':[[],[],''],'83':[[],[],''],'84':[[],[],'']};
const canFetch=new Set(['304','305','16','17','72','18','91','93']);   // exp.sh가 먼저 받아 주는 것
const rows=[];let bad=0;
for(const [seq,code,,...nm] of ord){
  const issues=[],notes=[];
  const c=code;
  const inList=bt.includes(seq);   // 이번에 돌릴 시험만 검사(목록에 없는 시험은 건너뜀)
  if(!inList)continue;
  if(!/^\d+$/.test(c)){issues.push('실행 불가 코드 '+c);}
  else{
    if(!nameSet.has(c))issues.push('NAME 없음');
    if(!(special.has(c)||old.has(c)||legacy.has(c)||onSet.has(c)||/^(1[0-9]{2}|[1-9])$/.test(c)&&(onSet.has(c))))issues.push('ad9.js에 on('+c+') 없음');
    if(special.has(c)&&!ex.includes('run'+c+'()')&&!['38','85','87','89'].includes(c))issues.push('run'+c+' 함수 없음');
  }
  const n=needs[c];if(n){ // 자료·키(PC에서만 의미)
    const miss=n[0].filter(f=>!has(f));if(miss.length&&!canFetch.has(c))notes.push('자료 없음: '+miss.join(','));
    n[1].forEach(k=>{if(!k.split('|').some(x=>process.env[x]))notes.push('키 없음: '+k)});
  }
  if(issues.length)bad++;
  rows.push(`${seq.padStart(3)} | ${c.padEnd(5)} | ${issues.length?'✗ '+issues.join(' · '):'✓'}${notes.length?'  (주의: '+notes.join(' · ')+')':''} | ${nm.join(' ').slice(0,40)}`);
}
console.log('시험 | 코드 | 정적 점검 | 이름');rows.forEach(r=>console.log(r));
// 공통 자료
const common=['data/events.csv','data/bars.json','data/bench.json','data/lists.json','data/first','data/eom/_cal.json','data/rates.json','data/divs.json'];
console.log('\n공통 자료:');common.forEach(f=>console.log((has(f)?'✓ ':'✗ ')+f));
['3_build.js','7_backtest.js','ad9.js','eta.js','2z_india.js','mk_data1990.sh','mk_data2003.sh','2u_intl.js','2w_em.js','2x_more.js','2g_daily.js','2o_flow_daily.js','2h_short.js','2d_sec.js','2r_insider.js','2n_dart.js','2q_dart_issue.js','2t_dart_event.js','2p_kiwoom_short.js','2s_kiwoom_kr.js','2o_krx_short.js','2i_sic.js','2j_sp500.js','cmp86.js','2l_flow_naver.js'].forEach(f=>{if(!has(f))console.log('✗ 스크립트 없음: '+f)});
console.log(`\n정적 점검 실패 ${bad}/${ord.length}`);process.exit(bad?1:0);
