#!/usr/bin/env bash
# 묶음 98(미국 1995~2004 시험)용 자료 폴더 data_1990 만들기 — 미국 종목만(data/lists.json의 미국), 월봉 1985년부터(DL_P1), 신호 1990년부터(MIN_YM=199001),
# 언제: 1985년부터의 미국 자료가 필요할 때(prep.sh가 부름) · 쓰는 법: bash tools/learn/mk_data1990.sh · 통과 기준: data_1990 폴더가 생김
#   매달 그 시점 시총 근사 상위 550(UNIVERSE=cap: 오늘 주식 수 × 그때 종가). 이미 있으면 건너뜀(다시 만들려면 rm -rf data_1990).
#   첫날 가격(일봉)은 3천 종목 × 36년이라 받지 않고 월봉 시가로 대신함: data_1990/first/<종목>.json = [[ym, 시가, 시가]]. 환율 없음(달러 기준). 금리는 data/rates.json 복사.
cd "$(dirname "$0")" || exit 1
D=$PWD/data_1990
if [ -f "$D/events.csv" ] && [ -d "$D/first" ]; then echo "data_1990 이미 있음"; exit 0; fi
[ -f data/lists.json ] || { echo "data/lists.json 없음: 먼저 stock_learn.bat"; exit 1; }
[ -f data/rates.json ] || echo "※ data/rates.json 없음: 금리 판단(국채10년)을 못 씀 — 먼저 stock_learn.bat(2e_rates.js)"
mkdir -p "$D/raw2" "$D/first"
node -e 'const fs=require("fs"); const a=JSON.parse(fs.readFileSync("data/lists.json","utf8")).filter(s=>s.mk==="US"&&s.cap>0); fs.writeFileSync(process.argv[1]+"/lists.json",JSON.stringify(a)); console.log("· 미국 종목 "+a.length+"개")' "$D" || exit 1
for f in rates.json macro.json; do [ -f data/$f ] && cp data/$f "$D/"; done
export DATA="$D"
echo "· 미국 월봉 받기(1985년부터, 처음이면 10~20분)"; DL_P1=473385600 node 2_download.js > "$D/mk_dl.log" 2>&1 || { tail -5 "$D/mk_dl.log"; exit 1; }
tr '\r' '\n' < "$D/mk_dl.log" | tail -1
echo "· 첫날 가격 = 월봉 시가로 대신"
node -e 'const fs=require("fs"),path=require("path"),D=process.env.DATA; let n=0; for (const f of fs.readdirSync(path.join(D,"raw2"))) { let a; try { a=JSON.parse(fs.readFileSync(path.join(D,"raw2",f),"utf8")); } catch(e) { continue; } if (!Array.isArray(a)||!a.length) continue; fs.writeFileSync(path.join(D,"first",f), JSON.stringify(a.filter(b=>b[1]>0).map(b=>[b[0],b[1],b[1]]))); n++; } console.log("  "+n+"종목")' || exit 1
echo "· events 만드는 중(MIN_YM=199001, 그 시점 시총 근사 상위 550)"; env UNIVERSE=cap LIQ_KR=0 LIQ_US=0 MIN_YM=199001 node 3_build.js > "$D/mk_build.log" 2>&1 || { tail -5 "$D/mk_build.log"; exit 1; }
tr '\r' '\n' < "$D/mk_build.log" | grep -v '^\s*$' | tail -2
echo "data_1990 완료"
