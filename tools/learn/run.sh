#!/usr/bin/env bash
# 월봉 10이평 매수 신호 학습 — PC Git Bash에서:   tools/learn/run.sh
# 언제: PC에서 학습할 때(stock_learn.bat) · 쓰는 법: 아래 · 통과 기준: 100%까지 가고 result/가 올라감
#   시험으로 조금만:  LIMIT=60 tools/learn/run.sh        기본이 묻지 않고 올리기, 안 올리려면: tools/learn/run.sh --no-push
# 처음부터 0% → 끝나면 100%. 받은 월봉은 data/raw2에 남아서, 끊기면 다시 실행하면 이어서 받음.
set -eo pipefail
cd "$(dirname "$0")"
YES=1   # 기본: 끝나면 묻지 않고 결과를 올림(사용자 지시). 올리지 않으려면 --no-push
for a in "$@"; do [ "$a" = "--no-push" ] && YES=0; done
command -v node >/dev/null || { echo "node가 없어요. https://nodejs.org 에서 LTS 설치 후 다시"; exit 1; }
# 종목 범위(2026-11-25 사용자 지시: "당시 시총 기준"): 넓은 목록(한국 전 종목 + 미국 3000)을 받고, 매달 그 시점 시총 상위(코스피 330·코스닥 220·미국 550 = 사이트와 같은 개수)만 후보로 인정.
#   그때의 시총 ≈ 그 달 종가 × 오늘 주식 수(근사, 3_build.js). 사이트 목록(Apps Script)이 "오늘 시총 상위"라 구매 기준과 일치.
#   예전 방식: 거래대금 상위 → UNIVERSE=turnover LIQ_KR=500 LIQ_US=500 tools/learn/run.sh   /   현재 시총 목록 → WIDE=0 UNIVERSE= LIQ_KR=0 LIQ_US=0 tools/learn/run.sh
export WIDE=${WIDE-1} UNIVERSE=${UNIVERSE-cap} LIQ_KR=${LIQ_KR-0} LIQ_US=${LIQ_US-0}
# 매매일지 시작(2026-12-02 사용자 "시작시점을 2005년부터"): 신호를 2003-01부터 만들고(MIN_YM) 시뮬·장부는 2005년 보고(첫 입금 2004-12 말)부터(BT_START).
#   첫날 가격(FD_P1=2003-01)·지수 비교(BENCH_FROM)도 같은 시작. 수급 자료는 2011-12부터라 그 전 달은 수급 규칙 없이 계산(옛 기간 시험과 같음). 예전(2012 보고·2011-12 입금)으로: MIN_YM=200812 BT_START=2012 FD_P1=1199145600 BENCH_FROM=201101 tools/learn/run.sh
export MIN_YM=${MIN_YM:-200301} BT_START=${BT_START:-2005} BT_START_YM=${BT_START_YM:-200502} FD_P1=${FD_P1:-1041379200} BENCH_FROM=${BENCH_FROM:-200301}
export SCORE_MODEL=${SCORE_MODEL:-ridge}    # 점수 모델: ridge(옛 선형, 기본) 또는 gbm(트리: 보유 제외 적용 뒤 이득이 사라져 채택 보류). 매매일지·장부 점수도 이것을 씀
export STAGE3=${STAGE3:-0}                  # 3단계(점수 모델 재학습 28가지 시험, 모두 탈락)는 건너뜀(2026-12-07). 켜려면 STAGE3=1 tools/learn/run.sh. 장부·다른 숫자는 안 바뀔 걸로 보고 첫 실행에서 시간·장부 일치를 확인 중
for n in 4 5 6 7 8 9 10 11 12 13 14; do v=STAGE$n; [ -z "${!v+x}" ] && export $v=0; done      # 4~14단계(연구 보고만 만들고 장부·사이트는 안 씀)도 기본 끔(2026-12-07 묶음 88·89: 켬/끔 장부·거래 같음, 백테스트 287→86초). 켜려면 STAGE4=1 등 또는 exp 묶음
EXPLORE=${EXPLORE:-0}          # 5_explore(explore.txt만 만듦, 약 3.5분)도 기본 건너뜀. 켜려면 EXPLORE=1
# 실행한 곳 표시: PC(Windows Git Bash)와 클라우드는 속도가 달라 실행 시간 기록·예상을 따로 관리(RUN_WHERE=pc|cloud로 바꿀 수 있음)
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WHERE=${RUN_WHERE:-pc};; *) WHERE=${RUN_WHERE:-cloud};; esac
D=${DATA:-data}; mkdir -p "$D"
export T0=$(date +%s)
LOG=$D/run.log; : > $LOG
say(){ echo "$1" | tee -a $LOG; }
done_(){ echo; say "■ $1 끝 · 지금 $(date '+%H:%M') · 시작 후 $(( ($(date +%s)-T0)/60 ))분"; }
LAST=$(date +%s); : > $D/steptimes.new
mark(){ local n=$(date +%s); echo "$1 $((n-LAST))" >> $D/steptimes.new; LAST=$n; }
say "===== 학습 시작 $(date '+%Y-%m-%d %H:%M') ====="
RT=$D/runtimes.txt; touch "$RT"

PFROM=0 PTO=1 node 1_lists.js | tee -a $LOG
done_ "종목 목록 (1/8)"
eval "$(node plan.js)"      # 진행률 구간 B1~B7 (이미 받은 월봉은 거의 0%, 지난 실행의 단계별 실측 시간 반영) + NEED(새로 받을 월봉 종목 수)
PRED=$(node eta.js learn "$WHERE" "${NEED:-0}")      # 같은 곳(pc/cloud) 지난 실측의 중앙값(받기 시간은 새로 받을 때만 더함)
[ -n "$PRED" ] && say "지난 $WHERE 실측 기준 이번 전체 약 $((PRED/60))분 → 100% 예상 $(date -d @$((T0+PRED)) '+%H:%M') (새로 받을 월봉 ${NEED:-0}개 · 진행 중에는 실측으로 계속 고침)" || say "($WHERE 실행 시간 기록이 아직 없어요. 이번 실행 시간을 기록해 다음부터 예상에 씁니다)"
LAST=$(date +%s); TDL=$LAST
[ -d "$D/raw" ] && { say "옛 월봉(3개월 간격 오류) 삭제"; rm -rf "$D/raw"; }
for k in 1 2 3; do
  PFROM=$B1 PTO=$B2 node 2_download.js | tee $D/dl.log || true; cat $D/dl.log >> $LOG
  grep -q '실패 0' $D/dl.log && break
  echo "실패한 것만 다시 받기 ($k/3)"
done
PFROM=$B2 PTO=$B2c node 2c_firstday.js | tee -a $LOG || true
PFROM=$B2c PTO=$B3 node 2d_sec.js | tee -a $LOG || true      # 미국 재무 공시(SEC) → data/sec (실패해도 계속: 재무 지표 실험만 빠짐)
PFROM=$B2c PTO=$B3 node 2b_macro.js | tee -a $LOG || true
PFROM=$B2c PTO=$B3 node 2e_rates.js | tee -a $LOG || true      # 미국 금리 하루 단위(FRED) → data/rates.json: 일지의 금리 판단(국채 10년 6개월 변화)에 씀. Node에서 FRED가 막히면 NODE_USE_ENV_PROXY=1
PFROM=$B2c PTO=$B3 node 2m_flow_naver.js | tee -a $LOG || true      # 한국 수급(외국인·기관 순매수) 최근 달을 네이버로 채움 → data/nv_flow: 일지의 '외국인·기관 같은 방향이면 안 삼' 규칙에 씀(과거 달은 data/krx_flow, 2k_flow.js)
done_ "월봉·첫날 가격·거시 지표 받기 (2/8)"
LAST=$(date +%s)
PFROM=$B3 PTO=$B4 node 3_build.js | tee -a $LOG
echo "· 배당 받기(이미 받은 종목은 건너뜀, 처음이면 10분 안팎)"; node 2f_div.js | tee -a $LOG || true      # 야후 배당 → data/div: 일지·백테스트가 보유 종목의 세후 배당을 현금으로 받는 데 씀(실패해도 계속: 그 종목은 배당 0)
done_ "매수 신호·정답·지표 (3/8)"; mark build
PFROM=$B4 PTO=$B5 node 4_train.js | tee -a $LOG
[ "$SCORE_MODEL" = gbm ] && { PFROM=$B4 PTO=$B5 node 4b_gbm.js | tee -a $LOG; }       # 사이트용 트리 점수 모델 → data/gbm.json (gbm 채택 때만. result/에 gbm.json이 있으면 사이트가 트리로 바뀜)
done_ "학습·검증 (4/8)"; mark train
if [ "$EXPLORE" = 1 ]; then PFROM=$B5 PTO=$B6 node 5_explore.js | tee -a $LOG; else echo "· 5_explore 건너뜀(EXPLORE=1로 켬)"; [ -f $D/explore.txt ] || echo "5_explore 건너뜀" > $D/explore.txt; fi
done_ "여러 실험 (5/8)"; mark explore
PFROM=$B6 PTO=$B7 node 6_check.js | tee -a $LOG
done_ "타이밍·종목 점검 (6/8)"; mark check
PFROM=$B7 PTO=100 node 7_backtest.js | tee -a $LOG
done_ "월 100만원 적립 시뮬레이션 (7/8)"; mark backtest
node 8b_bench.js > /dev/null 2>&1 || echo "지수 비교 자료(8b_bench.js)는 건너뜀"      # → data/bench.json (코스피·S&P500·나스닥100 월봉, 매매일지 비교용)
node 10_traits.js > /dev/null 2>&1 || echo "이긴·진 종목 공통점 분석(10_traits.js)은 건너뜀"      # → data/traits.txt (가격 지표 + 미국 재무 지표)
node 11_site.js > $D/site_check.log 2>&1 || echo "사이트 숫자·설명 점검(11_site.js)은 실패 — $D/site_check.log 확인"      # → data/site_stats.json(페이지 숫자 자동 갱신용)·data/site_check.txt(장부·설명·비용 일치 점검)
mv $D/steptimes.new $D/steptimes.txt      # 다음 실행의 진행률 계산에 씀
echo "$(date '+%Y-%m-%d %H:%M') learn@$WHERE total=$(( $(date +%s)-T0 )) $(tr '\n' ' ' < $D/steptimes.txt | sed 's/ *$//; s/ \([0-9]\)/=\1/g') download=$(( ${TDL:-0} > 0 ? $(date +%s)-TDL : 0 )) limit=${LIMIT:-0}" >> "$RT"; tail -40 "$RT" > "$RT.tmp" && mv "$RT.tmp" "$RT"      # 실행 시간 기록(다음 예상에 씀)
echo; cat $D/report.txt $D/explore.txt $D/check.txt $D/backtest.txt; [ -f $D/site_check.txt ] && { echo; echo "=== 사이트 숫자·설명 점검 ==="; cat $D/site_check.txt; }; cat $D/report.txt $D/explore.txt $D/check.txt $D/backtest.txt >> $LOG
echo; say "100% 완료 · 보고서: tools/learn/data/report.txt"

# 결과 올리기: 가중치·보고서만 result/에 복사해 커밋·push (사이트 코드는 안 건드림)
if [ -n "$LIMIT" ]; then say "시험 실행(LIMIT)이라 올리지 않아요."; exit 0; fi
if [ $YES = 0 ]; then A=n; else A=y; fi        # 묻지 않음: 기본은 올림(--no-push면 안 올림)
if [ "$A" = "y" ] || [ "$A" = "Y" ]; then
  mkdir -p result; [ -f $D/runtimes.txt ] && cp $D/runtimes.txt result/; cp $D/weights.json $D/report.txt $D/explore.txt $D/check.txt $D/backtest.txt result/; [ "$SCORE_MODEL" = gbm ] && [ -f $D/gbm.json ] && cp $D/gbm.json result/; for f in trades.json bars.json ledger.json divs.json traits.txt bench.json site_stats.json site_check.txt flow_out.txt; do [ -f $D/$f ] && cp $D/$f result/ || true; done
  git -c core.safecrlf=false add result
  git commit -q -m "학습 결과: 월봉 10이평 매수 신호 가중치 ($(date '+%Y-%m-%d'))" && git pull --rebase --autostash -q && git push -q && say "■ 올림 끝 (8/8). Claude에게 '올렸어'라고 알려 주세요."
else
  say "올리지 않았어요(--no-push). 나중에: cd tools/learn && mkdir -p result && cp data/weights.json data/report.txt result/ && git add result && git commit -m 결과 && git push"
fi
