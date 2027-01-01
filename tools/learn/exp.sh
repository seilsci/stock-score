#!/usr/bin/env bash
# 시험 실행기: run_exp.bat(바탕화면 stock_exp.bat)이 git pull 뒤 이 파일을 실행. 돌릴 시험은 exp_batches.txt의 번호(번호표 docs/EXP-ORDER.md, 새 시험을 넣는 여섯 곳은 스킬 stock-experiment)
# 언제: PC에서 시험을 돌릴 때(stock_exp.bat) · 쓰는 법: 아래 · 통과 기준: 시험마다 '## 시험 N' 결과가 exp_result.txt에
#   결과를 data/exp_result.txt에 이어 붙이고 클립보드에 복사, PC면 result/로 올림
#   골라 돌리기: tools/learn/exp.sh 108 109   /   절반 되풀이 횟수: AD8_HALVES=4 tools/learn/exp.sh …   (기본 6, 줄이면 빨라짐)
# (이전 시험 이름: AD8_MIX 한·미 비율, AD8_DIV 배당, AD8_REV 역배열 즉시 판매, AD8_ETF ETF 제외, AD8_TLH2·AD8_TLH 세금 줄이기, AD8_TP 익절 기준, AD8_TUNE 삼성전자·SK하이닉스, AD8_CASH, AD8_RISK, AD8_UNION, AD8_SKIP)
cd "$(dirname "$0")" || exit 1
# 실행한 곳 표시: PC(Windows Git Bash)와 클라우드는 속도가 달라 실행 시간 기록·예상을 따로 관리(RUN_WHERE=pc|cloud로 바꿀 수 있음)
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) WHERE=${RUN_WHERE:-pc};; *) WHERE=${RUN_WHERE:-cloud};; esac
export STAGE3=0 STAGE4=0 STAGE5=0 STAGE6=0 STAGE7=0 STAGE8=0 STAGE9=0 STAGE10=0 STAGE11=0 STAGE12=0 STAGE13=0 STAGE14=1 NODE_NO_WARNINGS=1
export AD8_HALVES="${AD8_HALVES:-6}"
# 끝나면 결과(data/exp_result.txt)를 result/exp_result.txt로 올려 Claude가 바로 읽게 함(2026-11-28 사용자 요청). 올리지 않으려면: stock_exp.bat 대신 exp.sh에 --no-push
PUSH=1; ARGS=(); for a in "$@"; do if [ "$a" = "--no-push" ]; then PUSH=0; else ARGS+=("$a"); fi; done; set -- "${ARGS[@]}"
# 돌릴 묶음: 인자가 있으면 그것, 없으면 exp_batches.txt(Claude가 그때그때 바꿔 올림 → 사용자는 stock_exp.bat만 켜면 됨), 그것도 없으면 옛 코드 1~28번(전부가 아님)
BATCHES="${*:-$(tr '\r\n' '  ' < exp_batches.txt 2>/dev/null)}"
# 점검 전용 모드(2026-12-08): 묶음 목록에 prep 라고 적으면(exp_batches.txt 또는 인자) 준비물 받기·여건 점검·자료 지문만 하고 시험은 안 돌림 → 전체 시험(1~103)이 돌 수 있는지 먼저 확인
PREP_ONLY=0; case " $BATCHES " in *" prep "*) PREP_ONLY=1; BATCHES="$(awk '$2 ~ /^[0-9]+$/{printf "%s ", $1}' exp_order.txt)";; esac
# 묶음 번호 = 시험 번호(시간순, docs/EXP-ORDER.md). 옛 코드 번호와 다르므로 exp_order.txt로 코드로 바꿔 실행(r105처럼 r를 붙이면 '새 규칙 다시' 105번 묶음)
if [ -n "${BATCHES// /}" ]; then IN="$BATCHES"; BATCHES=""; for x in $IN; do
  case "$x" in r*) c="R${x#r}";; *) c=$(awk -v s="$x" '$1==s{print $2}' exp_order.txt 2>/dev/null | head -1); c=${c:-$x}; case "$c" in *[!0-9]*) echo "── 묶음 $x 는 옛 환경 변수 시험이라 여기서 못 돌림(건너뜀)"; c="";; esac;; esac
  [ -n "$c" ] && BATCHES="$BATCHES $c"; done; BATCHES="${BATCHES# }"; fi
[ -z "${BATCHES// /}" ] && BATCHES="1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28"
declare -A NAME=([316]="미국을 정한 그대로 끝까지 · 밤마다 다시 뽑은 1위부터 · LOC를 놓치면 다시 뽑은 1위·다음 순위·포기" [315]="통과한 것을 미국 1995년부터의 옛 자료(닷컴 붕괴 포함)로 다시" [314]="111~117에서 통과한 것 모아 앞에서 고르고 뒤에서 확인·합치기" [313]="점수 상위 안에서 위험이 낮은 종목 고르기 — 지금 방식과 비교" [312]="손실을 막는 짝(인버스·채권·금·통장 나누기) — 지금 방식과 비교" [311]="시장 경보 20가지가 켜지면 쉼·절반·정리 — 지금 방식과 비교" [310]="계좌가 잃고 있을 때 줄이기(바닥 지키기·올해 손실 한도·연속 손실) — 지금 방식과 비교" [309]="위험할 때만 판매를 조이기(커진 종목·약한 장에 산 종목·초기 손실·이익 반납) — 지금 방식과 비교" [308]="잃을 돈을 먼저 정해 살 금액 맞추기(판매선·변동폭·지난 최악의 달 기준) — 지금 방식과 비교" [307]="큰돈이 한꺼번에 들어가는 달 줄이기(한 달·한 종목·석 달 한도, 종목 수 늘리기, 쉬기, 나눠 쓰기) — 지금 방식과 비교" [306]="한 종목을 새로 살 때 금액을 자산의 30·25·20·15%까지로 막기 — 지금 방식과 비교(2005년부터)" [304]="미국 종목 판매를 월말 1·2·3거래일 앞당기기(월말 판단·체결이 한국 첫날 구매 자금보다 늦을 때)" [305]="일 단위 수급(외국인·기관 20일 중 N일 순매수·5일 연속 순매수·5일 수급 강도·수급 규모 작은 종목 제외)" [303]="무작위 순위 대조 숫자 하나로 — 시험 100·104 씨앗 다시 + 새 씨앗, 모두 600번 분포(연평균·낙폭 중앙·95% 범위)" [302]="자산배분·지수 단위 전략(60/40·올웨더·영구·듀얼 모멘텀·자산군 로테이션·역변동성·변동성 타깃·지수 이평 타이밍)을 우리 전략과 같은 기간(2005~)·원화·배당 포함으로 비교" [300]="점수 순위 효과 — 거르기 단계별(옛 규칙·+한국6·미국10 판매·+수급) 무작위 순위 60번 대조" [301]="점수 순위 효과 — 후보 수 분포·후보 5개 이상인 달만(상위 4 vs 5~8위 vs 꼴찌 4 vs 무작위)" [202]="지수 필터·총 보유 상한(옛 AD8_RISK를 지금 규칙으로)" [203]="익절 기준 1.5·2·2.5·3·4배·없음(옛 AD8_TP를 지금 규칙으로)" [204]="손실 종목 미리 팔아 절세·손실 20% 이상 정리(옛 AD8_TLH·TLH2를 지금 규칙으로)" [211]="배당과 배당세 반영(옛 AD8_DIV를 지금 규칙으로)" [71]="인도 ETF(미국 INDA·EPI·SMIN·INDY + 한국 인도 ETF)를 시총 문턱 없이 강제로 넣고 후보가 된 달·점수 순위, 인도 ETF만 후보로 돌린 결과" [50]="한국·미국을 처음 보는 시장 시험과 같은 조건으로(현지 통화·배당 제외, 점수 상위 4·무작위·지수 보유·목록 균등 비교, 묶음 81과 같은 코드)" [69]="가능한 나라 전부(캐나다·호주·대만·싱가포르·멕시코·남아공·인도네시아·태국·말레이시아·튀르키예·이스라엘·폴란드·이탈리아·노르웨이·덴마크·오스트리아·칠레·아르헨티나·필리핀·포르투갈, 현지 통화) — 묶음 81과 같은 방식" [81]="신흥시장(인도 Nifty·브라질 Ibovespa·홍콩 항셍·중국 본토, 현지 통화) — 묶음 97과 같은 방식으로 처음 보는 시장에 지금 규칙·점수를 적용" [99]="무작위 순위 대조(같은 후보에서 순위만 무작위 60번 vs 점수 순, 지금 규칙)" [98]="미국 1995~2004(닷컴 거품·붕괴) — 지금 규칙·점수를 옛 기간에(data_1990, 무작위·S&P500·종목 균등과 비교)" [97]="처음 보는 시장(일본·영국·독일·프랑스·유럽 대형주, 현지 통화) — 지금 규칙·점수를 그대로(data/intl, 무작위·지수·목록 균등·한국미국 점수 옮겨 쓰기와 비교)" [96]="한국 지분 변동·자사주·무상증자·감자 공시(DART) — 임원·5% 주주 증감, 자사주 취득·처분, 무상증자·감자로 거르기·순위(반대·무작위 대조 포함)" [95]="점수 고정 — 2011·2014·2017·2020년 말까지 자료로 한 번만 학습하고 그 뒤 고정 vs 해마다 다시 학습(IC·가중치 변화·무작위 순위 대조)" [94]="한국 유상증자·CB·BW·EB 발행 공시(DART) — 증자·사채 낸 종목 제외·순위(무작위·반대 대조 포함)" [93]="대조: 상관 건너뛰기·재무 앞에 두기가 진짜 효과인지(무작위·반대·시장 쏠림·몰아 사기 분리)" [92]="본전 보호·보유 종목 가격 상관 분산" [91]="미국 재무 가치·자산 증가·분기 실적·주식 수(SEC)" [90]="신호 바꾸기(이평 앙상블 2개·하나라도·12개월 신고가 돌파·EMA10, events 다시 만듦)" [89]="4~14단계 켬/끔 저장 파일 다시 비교(만든 시각 제외)" [88]="4~14단계 켬/끔 결과 비교" [87]="3단계 켬/끔 저장 파일 다시 비교(만든 시각 제외)" [86]="3단계 켬/끔 결과 비교" [85]="종목 범위 전체 +10%~+100%(10% 단위)" [84]="종목 범위 경계 추적(신풍제약 시총 순위)" [83]="후보 추적(신풍제약 2020-03)" [82]="강한 시장에서 지수보다 센 종목 고르기" [66]="한국 대차잔고(키움)" [67]="한국 신용잔고율(키움)" [68]="한국 프로그램매매(키움)" [70]="체결 시점·남는 돈 채우기" [72]="미국 내부자 거래(SEC Form 4)" [73]="이미 많이 오른 종목 제외(10이평 대비 높이)" [74]="한국 판매 이평(6이평) 아래 후보 제외" [75]="후보 없는 달 지수 보유(2005~)" [76]="후보 없는 달 지수 보유: 환율 고정·판매 시점(2005~)" [77]="지수 보유 이득이 어디서 나왔나(연도별·거래 비교)" [78]="지수 거래 월별 점검(armed·판매 조건)" [79]="시험 시작 효과 확인(2005-01 후보 0개)" [80]="2006 시작(2005 워밍업) — 처음 보는 기간 다시 보기" [1]="매수 신호" [2]="순위" [3]="점수 모델" [4]="비중·구성" [5]="매도" [6]="자금·비용·세금" [7]="체결·시점" [8]="종목 범위" [9]="검증" [10]="다른 전략과 비교" [11]="조합·일관성 점검" [12]="판매 기준 이평 파고들기" [13]="판매 규칙 2(5이평 흔들어 보기)" [14]="점수 학습 바꾸기" [15]="신호 쪽 이평 길이(events 다시 만듦)" [16]="일봉 판단(일봉 받기 포함)" [17]="미국 공매도(공매도 받기 포함)" [18]="남은 시험 모음(지수·EMA·쌍별 학습·확인 시점 지표·업종·S&P500)" [19]="점수 오답 분석·손실 걸러내기" [20]="지친 말 점수(보유 종목이 지쳤는지)" [21]="바벨 구성(점수 + 대박 칸)" [22]="매수 신호 2" [23]="후보 순위 2" [24]="점수 모델 2(GBM·kNN·분위·새 지표)" [25]="비중·포트폴리오 2" [26]="매도 2" [27]="체결·운용·검증·비교 전략" [28]="종목 범위(events 다시 만듦)" [61]="미국 ETF 넣기/빼기(events 다시 만듦, 새 규칙)" [62]="남는 현금 3층 구조(오래 놀린 현금만 채권·금, 2005~)" [63]="금융소득종합과세 다른 소득(연봉) 가정별" [64]="한국 재무(DART: 영업이익·부채비율)" [65]="한국 공매도(KRX)" [29]="5번 후보 확인(위험 회피 판매·불타기)" [30]="매수 쉼 민감도·불타기 곡선" [31]="마무리 점검(걸어가며 고르기·큰 수익 종목 빼기)" [32]="양봉만 사기" [33]="꼬리 없는 짧은 양봉" [34]="같은 지수 ETF 하나만" [35]="한국 수급(외국인·기관 순매수)" [36]="수급 확인(둘 다 순매수 제외·앞뒤 나눔)" [37]="엇갈린 수급 튼튼한가(문턱·기간·큰 수익 빼기·무작위 대조)" [38]="네이버 수급 vs KRX 수급 비교(백테스트 아님)" [39]="매도 대금 나눠 넣기(2~12달)" [40]="후보 전 종목 100만원씩" [41]="점수 하위 빼고 전부 100만원씩" [42]="소수점 주(주 수 제한 없이)" [43]="점수 강화(수급 지표·손실 피하기 정답)" [44]="옛 기간 포함(2005~, DATA=data_2003 필요)" [45]="남는 현금 지수 투자(2005~)" [46]="금리·유예·익절·한국 이평 재확인(2005~)" [47]="남는 현금을 채권·금 ETF에(2005~)" [48]="IRR·폭락 종목·거래정지 종목 확인(2005~, 백테스트 아님)" [49]="양도세 5월 납부·모자란 세금만큼만 미리 판다" [51]="한·미 비율 고정(옛 AD8_MIX)" [52]="역배열 즉시 판매(옛 AD8_REV)" [53]="후보 묶기: 돌파만 한 종목도(옛 AD8_UNION)" [54]="합치기: 금리·확인 기한·앞순위 비중(옛 AD8_COMBO)" [55]="재투자 비중(옛 AD8_REINV)" [56]="걸어가며 고르기 594가지(옛 AD8_WF, 오래 걸림)" [57]="산 달 말 판매 건너뛰기(옛 AD8_SKIP)" [58]="같은 회사는 하나만(옛 AD8_CO)" [59]="점수 재학습 28가지(옛 3단계, 오래 걸림)" [60]="설정 재검증 걸어가며 고르기·절반 되풀이(옛 4·5단계, 오래 걸림)" [105]="(새 규칙) 매도" [106]="(새 규칙) 자금·비용·세금" [112]="(새 규칙) 판매 기준 이평 파고들기" [113]="(새 규칙) 판매 규칙 2" [139]="(새 규칙) 매도 대금 나눠 넣기" [144]="(새 규칙) 옛 기간 포함(2005~)" [145]="(새 규칙) 남는 현금 지수 투자(2005~)" [146]="(새 규칙) 금리·유예·익절·한국 이평(2005~)" [147]="(새 규칙) 남는 현금을 채권·금 ETF에(2005~)")
# 묶음 15: 신호·정답·지표를 n이평으로 다시 만든 events(3_build.js MA_N=n)로 시험 → 끝나면 원래 events.csv로 되돌림(중간에 멈춰도 다음 실행 때 events_keep.csv가 남아 있으면 자동 복구)
# events를 다시 만들 때는 stock_learn(run.sh)과 같은 종목 범위 환경변수를 써야 비교가 됨(옛 묶음 15는 이 환경변수 없이 만들어 다른 종목 범위 결과였음 → 2026-11-27 고침)
BUILD_ENV="WIDE=1 UNIVERSE=cap LIQ_KR=0 LIQ_US=0"
run84(){          # 종목 범위 경계 추적(3_build.js TRACE_CAP): events를 건드리지 않고 그 종목의 달별 시총 순위만 출력
  rm -f data/cap_trace.txt; env $BUILD_ENV TRACE_CAP="${TRACE_CAP:-019170.KS}" TRACE_FROM="${TRACE_FROM:-201801}" TRACE_TO="${TRACE_TO:-202012}" CAP_TRACE_ONLY=1 node 3_build.js > data/exp_run_84.log 2>&1 && [ -s data/cap_trace.txt ]
}
run90(){          # 묶음 90(events는 stock_learn과 같은 시작 MIN_YM=200301로 만듦 → 지금 events와 같은 조건에서 신호 방식만 다름): 신호 방식(SIG_MODE)마다 events를 다시 만들어(3_build.js) 시험 → 끝나면 원래 events.csv로 되돌림(중간에 멈췄으면 다음 실행 때 events_keep.csv로 자동 복구)
  [ -f data/events_keep.csv ] && cp data/events_keep.csv data/events.csv
  cp data/events.csv data/events_keep.csv || return 1
  trap 'cp data/events_keep.csv data/events.csv 2>/dev/null' EXIT
  : > data/exp_run_90.log; : > data/bt90.txt; local rc=0 m
  for m in ${SIG90:-base ens2 ensany hi12 ema10}; do
    echo "   · 신호 ${m} events 다시 만드는 중 $(date '+%H:%M')"
    if env $BUILD_ENV MIN_YM=200301 SIG_MODE=$m node 3_build.js >> data/exp_run_90.log 2>&1 && SIG_MODE=$m AD9=90 node 7_backtest.js >> data/exp_run_90.log 2>&1; then
      { echo "---- 신호 ${m} ----"; awk '/^## (확인 매수 후속|90 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; } >> data/bt90.txt
    else rc=1; echo "---- 신호 ${m} 실행 오류 ----" >> data/bt90.txt; tr '\r' '\n' < data/exp_run_90.log | tail -5 >> data/bt90.txt; fi
  done
  cp data/events_keep.csv data/events.csv && rm -f data/events_keep.csv; trap - EXIT
  return $rc
}
run15(){
  [ -f data/events_keep.csv ] && cp data/events_keep.csv data/events.csv   # 지난번에 중간에 멈췄다면 복구
  cp data/events.csv data/events_keep.csv || return 1
  trap 'cp data/events_keep.csv data/events.csv 2>/dev/null' EXIT
  : > data/exp_run_15.log; : > data/bt15.txt; local rc=0 n
  for n in ${MA15:-10 5 7 15 20}; do
    echo "   · 신호 ${n}이평 events 다시 만드는 중 $(date '+%H:%M')"
    if env $BUILD_ENV MA_N=$n node 3_build.js >> data/exp_run_15.log 2>&1 && MA_N=$n AD9=15 node 7_backtest.js >> data/exp_run_15.log 2>&1; then
      { echo "---- 신호 ${n}이평 ----"; awk '/^## (확인 매수 후속|1[2-9]|[2-4][0-9] )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; } >> data/bt15.txt
    else rc=1; echo "---- 신호 ${n}이평 실행 오류 ----" >> data/bt15.txt; tr '\r' '\n' < data/exp_run_15.log | tail -5 >> data/bt15.txt; fi
  done
  cp data/events_keep.csv data/events.csv && rm -f data/events_keep.csv; trap - EXIT
  return $rc
}
# 묶음 28: 종목 범위(시총 상위 개수)를 바꿔 events를 다시 만들어 시험(코스피·코스닥·미국 개수). 첫 줄 '기본'은 events를 다시 만들어도 지금 결과와 같은지 확인용
run61(){          # 미국 ETF 넣기/빼기: 같은 새 규칙(AD9_REAL=1)으로 events를 ETF 포함/제외로 각각 만들어 기준 3가지 + 실제 거래의 미국 ETF 몫을 비교
  [ -f data/events_keep.csv ] && cp data/events_keep.csv data/events.csv
  cp data/events.csv data/events_keep.csv || return 1
  trap 'cp data/events_keep.csv data/events.csv 2>/dev/null' EXIT
  : > data/exp_run_61.log; : > data/bt61.txt; local rc=0 lab ne
  for c in "미국 ETF 포함(지금):0" "미국 ETF 제외:1"; do
    lab=${c%%:*}; ne=${c##*:}
    echo "   · $lab events 다시 만드는 중 $(date '+%H:%M')"
    if env $BUILD_ENV NO_US_ETF=$ne node 3_build.js >> data/exp_run_61.log 2>&1 && NO_US_ETF=$ne CAP_LABEL="$lab" AD9_REAL=1 AD9=28 node 7_backtest.js >> data/exp_run_61.log 2>&1; then
      { echo "---- $lab ----"; awk '/^## (확인 매수 후속 28|28 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt
        node -e "const L=require('./data/ledger.json'),E=new Set(require('./us_etf.json').etfs.map(e=>e.y));let n=0,w=0,p=0,t=0,tp=0;for(const m of Object.values(L.months))for(const s of m.sells){t++;tp+=s.amt-s.basis;if(E.has(s.y)){n++;p+=s.amt-s.basis;if(s.ret>0)w++}}const k=Object.keys(L.months).sort(),l=L.months[k.at(-1)];console.log('장부: 최종 평가액 '+(Math.round((l.cash+l.holdVal)/1e6)/100)+'억 · 거래 '+t+'건 · 그중 미국 ETF '+n+'건(이긴 '+w+', 손익 '+Math.round(p/1e4)+'만원) · 전체 판매 손익 '+Math.round(tp/1e4)+'만원')"; } >> data/bt61.txt
    else rc=1; echo "---- $lab 실행 오류 ----" >> data/bt61.txt; tr '\r' '\n' < data/exp_run_61.log | tail -5 >> data/bt61.txt; fi
  done
  cp data/events_keep.csv data/events.csv && rm -f data/events_keep.csv; trap - EXIT
  return $rc
}
run28(){          # 종목 범위 경계 민감도(2026-12-07 사용자 "3번"): 기본 = 각 시장 인정 개수를 ±10% 흔든 9가지. 예전 큰 폭 목록은 CFG28="코스피100:100:200:500 ..."로 직접 지정

  [ -f data/events_keep.csv ] && cp data/events_keep.csv data/events.csv
  cp data/events.csv data/events_keep.csv || return 1
  trap 'cp data/events_keep.csv data/events.csv 2>/dev/null' EXIT
  : > data/exp_run_28.log; : > data/bt28.txt; local rc=0 c lab kp kq us
  for c in ${CFG28:-기본:300:200:500 코스피270:270:200:500 코스피330:330:200:500 코스닥180:300:180:500 코스닥220:300:220:500 미국450:300:200:450 미국550:300:200:550 전체-10%:270:180:450 전체+10%:330:220:550}; do
    IFS=: read lab kp kq us <<< "$c"
    echo "   · 종목 범위 $lab(코스피 $kp·코스닥 $kq·미국 $us) events 다시 만드는 중 $(date '+%H:%M')"
    if env $BUILD_ENV CAP_KOSPI=$kp CAP_KOSDAQ=$kq CAP_US=$us node 3_build.js >> data/exp_run_28.log 2>&1 && CAP_LABEL="$lab" AD9=28 node 7_backtest.js >> data/exp_run_28.log 2>&1; then
      { echo "---- 종목 범위 $lab (코스피 $kp · 코스닥 $kq · 미국 $us) ----"; awk '/^## (확인 매수 후속 28|28 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; } >> data/bt28.txt
    else rc=1; echo "---- 종목 범위 $lab 실행 오류 ----" >> data/bt28.txt; tr '\r' '\n' < data/exp_run_28.log | tail -5 >> data/bt28.txt; fi
  done
  cp data/events_keep.csv data/events.csv && rm -f data/events_keep.csv; trap - EXIT
  return $rc
}
run86(){          # 3단계 켬/끔 비교(2026-12-07 사용자): learn과 같은 조건(모든 단계 켬)으로 7_backtest.js를 STAGE3=1, STAGE3=0 두 번 돌려 장부·거래·보고서가 같은지, 시간이 얼마나 다른지 봄
  mkdir -p data/cmp86; : > data/bt86.txt; local m t0 sec rc=0 f
  for m in 1 0; do
    t0=$(date +%s)
    env -u AD9 -u AD9_REAL STAGE3=$m STAGE4=1 STAGE5=1 STAGE6=1 STAGE7=1 STAGE8=1 STAGE9=1 STAGE10=1 STAGE11=1 STAGE12=1 STAGE13=1 STAGE14=1 node 7_backtest.js > data/exp_run_86_$m.log 2>&1 || { rc=1; echo "STAGE3=$m 실행 오류" >> data/bt86.txt; tail -5 data/exp_run_86_$m.log >> data/bt86.txt; }
    sec=$(( $(date +%s)-t0 )); echo "STAGE3=$m 백테스트 ${sec}초" >> data/bt86.txt; eval "SEC86_$m=$sec"
    for f in ledger.json trades.json backtest.txt flow_out.txt divs.json; do [ -f data/$f ] && cp data/$f data/cmp86/${m}_$f; done
  done
  { echo; echo "파일          3단계 켬 vs 끔"
    for f in ledger.json trades.json flow_out.txt divs.json; do
      if [ -f data/cmp86/1_$f ] && [ -f data/cmp86/0_$f ]; then cmp -s data/cmp86/1_$f data/cmp86/0_$f && echo "$f  같음" || echo "$f  다름"; else echo "$f  없음"; fi
    done
    echo; echo "backtest.txt 차이(줄 수) — 켬에만 있는 줄 / 끔에만 있는 줄"
    diff data/cmp86/1_backtest.txt data/cmp86/0_backtest.txt | awk '/^</{a++} /^>/{b++} END{printf "켬에만 %d · 끔에만 %d\n", a, b}'
    echo "(3단계 보고 블록만 켬에만 있으면 정상. 끔에만 있는 줄이 있거나 다른 곳이 다르면 영향 있음)"
    echo "-- 차이 앞부분 --"; diff data/cmp86/1_backtest.txt data/cmp86/0_backtest.txt | head -12 | cut -c1-160
    echo "-- 차이 중 3단계 보고 밖(헤더 '## 3단계' 이전·이후 구분 없이 처음 다른 줄 번호) --"
    cmp data/cmp86/1_backtest.txt data/cmp86/0_backtest.txt 2>&1 | head -1
  } >> data/bt86.txt
  return $rc
}
run88(){          # 4~14단계 켬/끔 비교(2026-12-07 사용자 "비슷한 시험도 빼도 되나"): 3단계는 끄고 STAGE4~14를 모두 켠 것(learn 지금)과 모두 끈 것을 비교
  mkdir -p data/cmp88; : > data/bt88.txt; local m t0 sec rc=0 f
  for m in 1 0; do
    t0=$(date +%s)
    env -u AD9 -u AD9_REAL STAGE3=0 STAGE4=$m STAGE5=$m STAGE6=$m STAGE7=$m STAGE8=$m STAGE9=$m STAGE10=$m STAGE11=$m STAGE12=$m STAGE13=$m STAGE14=$m node 7_backtest.js > data/exp_run_88_$m.log 2>&1 || { rc=1; echo "4~14단계 STAGE=$m 실행 오류" >> data/bt88.txt; tail -5 data/exp_run_88_$m.log >> data/bt88.txt; }
    sec=$(( $(date +%s)-t0 )); echo "4~14단계 STAGE=$m 백테스트 ${sec}초" >> data/bt88.txt; eval "SEC86_$m=$sec"
    for f in ledger.json trades.json backtest.txt flow_out.txt divs.json; do [ -f data/$f ] && cp data/$f data/cmp88/${m}_$f; done
  done
  { echo; echo "파일          4~14단계 켬 vs 끔"
    for f in ledger.json trades.json flow_out.txt divs.json; do
      if [ -f data/cmp88/1_$f ] && [ -f data/cmp88/0_$f ]; then cmp -s data/cmp88/1_$f data/cmp88/0_$f && echo "$f  같음" || echo "$f  다름"; else echo "$f  없음"; fi
    done
    echo; echo "backtest.txt 차이(줄 수) — 켬에만 있는 줄 / 끔에만 있는 줄"
    diff data/cmp88/1_backtest.txt data/cmp88/0_backtest.txt | awk '/^</{a++} /^>/{b++} END{printf "켬에만 %d · 끔에만 %d\n", a, b}'
    echo "(4~14단계 보고 블록만 켬에만 있으면 정상. 끔에만 있는 줄이 있거나 다른 곳이 다르면 영향 있음)"
    echo "-- 차이 앞부분 --"; diff data/cmp88/1_backtest.txt data/cmp88/0_backtest.txt | head -12 | cut -c1-160
    echo "-- 차이 중 3단계 보고 밖(헤더 '## 3단계' 이전·이후 구분 없이 처음 다른 줄 번호) --"
    cmp data/cmp88/1_backtest.txt data/cmp88/0_backtest.txt 2>&1 | head -1
  } >> data/bt88.txt
  return $rc
}
# 묶음 44~47: 옛 기간(2005~) 시험 — data_2003이 없으면 mk_data2003.sh가 data/에서 만듦(첫 실행은 첫날 가격 받기로 20~30분), 결과는 data_2003/backtest.txt
runold(){
  ./mk_data2003.sh || return 1
  ( export DATA="$PWD/data_2003" BT_START=$([ "$1" = 80 ] && echo 2006 || echo 2005) BENCH_FROM=200301 NODE_USE_ENV_PROXY=1
    if [ "$1" = 48 ]; then node ck_old.js > "data_2003/exp_run_48.log" 2>&1; else AD9="$1" node 7_backtest.js > "data_2003/exp_run_$1.log" 2>&1; fi )
}
# 묶음 51~60: 옛 시험(AD8_ 환경변수·3~5단계 블록)을 지금 코드·자료로 다시 — 클라우드에서만 해 본 것들을 PC에서 재확인
runlegacy(){
  local F
  case "$1" in
    51) F="AD8_MIX=1";; 52) F="AD8_REV=1";; 53) F="AD8_UNION=1";; 54) F="AD8_COMBO=1";; 55) F="AD8_REINV=1";;
    56) F="AD8_WF=1 AD8_WF_N=3,4,6";; 57) F="AD8_SKIP=1";; 58) F="AD8_CO=1";; 59) F="STAGE3=1";; 60) F="STAGE4=1 STAGE5=1";;
  esac
  env $F node 7_backtest.js > "data/exp_run_$1.log" 2>&1
}
# 묶음 97: 처음 보는 시장 — data/intl에 해외 목록(intl_lists.json)·월봉·첫날 가격을 받고 events를 만들어 지금 규칙·점수 방식을 그대로 돌림(결과 data/intl/backtest.txt)
run97(){
  local D="$PWD/data/intl" L="$PWD/data/exp_run_97.log"
  node 2u_intl.js > "$L" 2>&1 || return 1
  ( export DATA="$D"
    echo "── 해외 월봉 받기(처음이면 5~10분) $(date '+%H:%M')"; node 2_download.js || exit 1
    echo "── 해외 첫날 가격 받기(처음이면 10~20분) $(date '+%H:%M')"; FD_P1=1199145600 node 2c_firstday.js || exit 1
    echo "── 해외 events 만들기 $(date '+%H:%M')"; node 3_build.js || exit 1
    echo "── 해외 백테스트(AD9=97) $(date '+%H:%M')"; MAIN_DATA="$PWD/data" AD9=97 node 7_backtest.js || exit 1 ) >> "$L" 2>&1 || return 1
  { grep -a '^(97 ' "$D/backtest.txt"; awk '/^## (확인 매수 후속 97|97 )/{p=1} /^## 체결 가정/{p=0} p' "$D/backtest.txt"; } > data/bt97.txt
}
# 묶음 81: 신흥시장(인도·브라질·홍콩·중국 본토) — 묶음 97과 같은 방식·같은 판정. 2w_em.js가 지수 구성 종목 목록을 공개 출처에서 받아 data/em에 만들고(막힌 나라는 건너뜀), 월봉·첫날 가격·events → AD9=81 백테스트(결과 data/em/backtest.txt)
run81(){
  local D="$PWD/data/em" L="$PWD/data/exp_run_81.log"
  node 2w_em.js > "$L" 2>&1 || { tail -3 "$L"; return 1; }
  ( export DATA="$D"
    echo "── 신흥시장 월봉 받기(처음이면 5~10분) $(date '+%H:%M')"; node 2_download.js || exit 1
    echo "── 신흥시장 첫날 가격 받기(처음이면 10~20분) $(date '+%H:%M')"; FD_P1=1199145600 node 2c_firstday.js || exit 1
    echo "── 신흥시장 events 만들기 $(date '+%H:%M')"; node 3_build.js || exit 1
    echo "── 신흥시장 백테스트(AD9=81) $(date '+%H:%M')"; MAIN_DATA="$PWD/data" AD9=81 node 7_backtest.js || exit 1 ) >> "$L" 2>&1 || return 1
  { grep -a '^(97 ' "$D/backtest.txt"; awk '/^## (확인 매수 후속 81|97 |81 )/{p=1} /^## 체결 가정/{p=0} p' "$D/backtest.txt" | sed 's/^## 97 /## 81 /'; } > data/bt81.txt
}
# 묶음 50: 한국·미국을 처음 보는 시장(묶음 81·69)과 같은 코드·같은 판정으로 — 자료는 우리 한국·미국 목록(data, 새 월봉 받기 없음)
run50(){
  local L="$PWD/data/exp_run_50.log"
  AD9=81 AD9_KRUS=1 node 7_backtest.js > "$L" 2>&1 || { tail -3 "$L"; return 1; }
  awk '/^## (확인 매수 후속 81|97 |81 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt | sed 's/^## 97 /## 50 /' > data/bt50.txt
}
# 묶음 71: 인도 ETF 강제 포함 — 2z_india.js가 data/lists.json에 인도 ETF(미국 4 + 한국)를 넣고, 새 월봉·첫날 가격을 받아 events를 FORCE_SYMS(시총 문턱 건너뛰기)로 다시 만든 뒤 AD9=71(후보 점검 + 인도 ETF만 후보) 백테스트. 끝나면 lists.json·events.csv 되돌림
run71(){
  local L="$PWD/data/exp_run_71.log"
  cp data/lists.json data/lists_keep71.json && { [ -f data/events_keep.csv ] && cp data/events_keep.csv data/events.csv; cp data/events.csv data/events_keep.csv; } || return 1
  trap 'cp data/lists_keep71.json data/lists.json 2>/dev/null; cp data/events_keep.csv data/events.csv 2>/dev/null' EXIT
  : > "$L"; local rc=0 SYMS
  { node 2z_india.js && node 2_download.js && node 2c_firstday.js; } >> "$L" 2>&1 || rc=1
  SYMS=$(cat data/india_syms.txt 2>/dev/null)
  if [ $rc = 0 ]; then echo "── 인도 ETF 강제 포함 events 만들기 $(date '+%H:%M') ($SYMS)"
    env $BUILD_ENV FORCE_SYMS="$SYMS" node 3_build.js >> "$L" 2>&1 && AD9=71 IND_SYMS="$SYMS" node 7_backtest.js >> "$L" 2>&1 || rc=1; fi
  { grep -a '^인도 ETF' "$L"; awk '/^## (확인 매수 후속 71|71 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; } > data/bt71.txt
  [ $rc = 0 ] || { echo "---- 실행 오류 ----" >> data/bt71.txt; tr '\r' '\n' < "$L" | tail -5 >> data/bt71.txt; }
  cp data/lists_keep71.json data/lists.json && rm -f data/lists_keep71.json; cp data/events_keep.csv data/events.csv && rm -f data/events_keep.csv; trap - EXIT
  return $rc
}
# 묶음 69: 가능한 나라 전부 — 2x_more.js가 위키백과 지수 문서에서 구성 종목을 받아 data/em2에 만들고(못 받은 나라는 건너뜀), 묶음 81과 같은 방식·판정(AD9=81 코드, 결과 data/em2/backtest.txt)
run69(){
  local D="$PWD/data/em2" L="$PWD/data/exp_run_69.log"
  node 2x_more.js > "$L" 2>&1 || { tail -3 "$L"; return 1; }
  ( export DATA="$D"
    echo "── 추가 나라 월봉 받기(처음이면 10~20분) $(date '+%H:%M')"; node 2_download.js || exit 1
    echo "── 추가 나라 첫날 가격 받기(처음이면 15~30분) $(date '+%H:%M')"; FD_P1=1199145600 node 2c_firstday.js || exit 1
    echo "── 추가 나라 events 만들기 $(date '+%H:%M')"; node 3_build.js || exit 1
    echo "── 추가 나라 백테스트(AD9=81) $(date '+%H:%M')"; MAIN_DATA="$PWD/data" AD9=81 node 7_backtest.js || exit 1 ) >> "$L" 2>&1 || return 1
  { grep -a '^※' "$L"; grep -a '^추가 나라' "$L"; grep -a '^(97 ' "$D/backtest.txt"; awk '/^## (확인 매수 후속 81|97 |81 )/{p=1} /^## 체결 가정/{p=0} p' "$D/backtest.txt" | sed 's/^## 97 /## 69 /'; } > data/bt69.txt
}
# 묶음 98: 미국 1995~2004 — data_1990(mk_data1990.sh: 미국 월봉 1985~, 신호 1990~, 그 시점 시총 근사 상위 550)으로 BT_START=1995 백테스트(결과 data_1990/backtest.txt)
run98(){
  ./mk_data1990.sh > data/exp_run_98.log 2>&1 || return 1
  ( export DATA="$PWD/data_1990" BT_START=1995; AD9=98 node 7_backtest.js ) >> data/exp_run_98.log 2>&1 || return 1
  awk '/^## (확인 매수 후속 98|98 )/{p=1} /^## 체결 가정/{p=0} p' data_1990/backtest.txt > data/bt98.txt
}
# 시험 110~118·120(코드 306~314·316): 사이트 장부(run.sh)와 같은 시작(첫 입금 2005-02) — 자료는 지금 data/ 그대로라 '지금 방식'이 장부와 같게 나옴. 111~117은 결과를 data/loss_<코드>.json에도 남겨 118·119가 이어 씀
run2005(){ BT_START=2005 BT_START_YM=200502 AD9=$1 node 7_backtest.js > "data/exp_run_$1.log" 2>&1; }
# 시험 119(코드 315): 앞에서 통과한 규칙을 옛 미국 자료(data_1990, 묶음 98과 같은 것)로 1995년부터
run315(){
  ./mk_data1990.sh > data/exp_run_315.log 2>&1 || return 1
  local f; for f in rates.json macro.json sic.json; do [ -f data/$f ] && cp data/$f data_1990/; done
  ( export DATA="$PWD/data_1990" BT_START=1995; AD9=315 node 7_backtest.js ) >> data/exp_run_315.log 2>&1
}
OUT=data/exp_result.txt
# 이어하기(2026-11-28 사용자 요청): 같은 코드(git 커밋)·같은 묶음 목록으로 시작한 실행이 중간에 끊겼으면(FINISHED 표시 없음) 끝난 묶음은 건너뛰고 남은 것만 이어서 함. 정상 종료했거나 목록·코드가 바뀌었으면 처음부터
ST=data/exp_state.txt; SIG="$(git rev-parse HEAD 2>/dev/null) $BATCHES"; RESUME=0
if [ -f "$ST" ] && [ "$(head -1 "$ST")" = "SIG $SIG" ] && ! grep -qx FINISHED "$ST" && [ -f "$OUT" ]; then RESUME=1; echo "── 이전 실행이 중간에 끊겼어요: 끝난 묶음 $(grep -c '^DONE ' "$ST")개는 건너뛰고 이어서 합니다"; else : > "$OUT"; echo "SIG $SIG" > "$ST"; fi
RT=data/runtimes.txt; touch "$RT"
# 지난 같은 곳($WHERE) 실행의 묶음별 실측 시간(초): 기록이 없으면 어림값 70초(클라우드에서 잰 값)
prev_b(){ node eta.js exp "$WHERE" "${1#R}"; }      # 같은 곳 최근 3번 중앙값(기록 없으면 70초)
NB=0; EXP_TOT=0; for B in $BATCHES; do NB=$((NB+1)); EXP_TOT=$((EXP_TOT + $(prev_b $B))); done
T0=$(date +%s); DONE_N=0; DONE_EXP=0; DONE_REAL=0; REC=""
hm(){ date -d @"$1" '+%H:%M'; }
# 준비물 미리 받기(2026-12-08): 없는 자료를 먼저 받음(이미 있으면 건너뜀, 이어받기). 못 받은 것은 결과 맨 위에 적힘
if [ "$RESUME" != 1 ]; then PREP_OUT="$OUT" bash ./prep.sh "$BATCHES" 2>&1; fi
# 여건 점검(2026-12-08): 시험 1~103이 돌 수 있는지(코드·실행 함수·자료·키)를 결과 맨 위에 남김. 자료·키 '주의'는 그 시험이 건너뛰어질 수 있다는 뜻
if [ "$RESUME" != 1 ]; then { echo "################ 여건 점검(preflight.js)"; node preflight.js 2>&1 | grep -v '| ✓ |  *[^(]' | grep -v '^[ 0-9]* | [0-9]* *| ✓ | '; } >> "$OUT"; fi
# 자료 지문(2026-12-08): 이 실행이 어떤 자료·코드로 돌았는지 결과 맨 위에 남김 → 나중에 "기준이 달라서 숫자가 다른가"를 지문으로 확인(baseline_check.js). 같은 지문 = 같은 기준.
if [ "$RESUME" != 1 ]; then
  FP_E=$(sha1sum data/events.csv 2>/dev/null | cut -c1-8); FP_N=$(wc -l < data/events.csv 2>/dev/null); FP_L=$(tail -1 data/events.csv 2>/dev/null | cut -c1-24)
  FP_B=$(ls data/bars* 2>/dev/null | head -1); FP_BS=$( [ -n "$FP_B" ] && sha1sum "$FP_B" 2>/dev/null | cut -c1-8 )
  echo "################ 자료 지문 · events $FP_E ($FP_N줄) · 끝 $FP_L · 월봉 ${FP_BS:-없음} · 코드 $(git rev-parse --short HEAD 2>/dev/null) · $(date '+%Y-%m-%d %H:%M')" >> "$OUT"
fi
if [ "$PREP_ONLY" = 1 ]; then echo "################ 점검 전용 모드: 준비물 받기·여건 점검만 하고 시험은 돌리지 않음(돌릴 시험 ${BATCHES// /,})" >> "$OUT"; echo "── 점검 전용 모드: 시험은 건너뜁니다"; BATCHES=""; fi
[ "$PREP_ONLY" = 1 ] || echo "시험 시작: $(date '+%H:%M') — 묶음 ${BATCHES} · 지난 $WHERE 실측 기준 전체 약 $((EXP_TOT/60))분 → 100% 예상 $(hm $((T0+EXP_TOT)))"
for B in $BATCHES; do
  if [ "$RESUME" = 1 ] && grep -qx "DONE $B" "$ST"; then echo "── 묶음 $(awk -v c="${B#R}" '$2==c{print $1}' exp_order.txt 2>/dev/null | head -1) 이미 끝남(건너뜀)"; DONE_N=$((DONE_N+1)); DONE_EXP=$((DONE_EXP + $(prev_b $B))); DONE_REAL=$((DONE_REAL + $(prev_b $B))); continue; fi
  RPFX=0; case "$B" in R*) RPFX=1; B=${B#R};; esac
  TB=$(date +%s); BB=$B; RE=$RPFX; [ "$RE" = 1 ] && BB=$((B%100))      # r105 = 105번(새 규칙) = (번호−100)번 묶음을 새 규칙(양도세 5월 납부·4월 미리 확보·배당 세후)으로 다시. 그 밖의 번호는 exp_order.txt의 코드
  SN=$(awk -v c="$B" '$2==c{print $1}' exp_order.txt 2>/dev/null | head -1); SN=${SN:-$B}; [ "$RPFX" = 1 ] && SN="r$B"; SEQ=""
  if [ "$RE" = 1 ]; then export AD9_REAL=1; else unset AD9_REAL; fi
  case "$BB" in 202|203|204|211|302|304|305|306|307|308|309|310|311|312|313|314|315|316) export AD9_REAL=1;; esac      # 옛 2·3·4·11번을 지금 규칙(새 규칙: 배당·양도세 5월 납부)으로 다시 만든 묶음
  if [ "$BB" = 64 ]; then if [ -n "$DART_KEY" ]; then echo "── DART 한국 재무제표 받기(이어받기, 하루 요청 한도에 걸리면 멈추고 내일 이어받음) $(date '+%H:%M')"; node 2n_dart.js 2>&1; else echo "── DART_KEY 없음: 재무 받기 건너뜀(결과는 '자료 없음'으로 나옴)"; fi; fi
  if [ "$BB" = 94 ]; then if [ -n "$DART_KEY" ]; then echo "── DART 한국 재무 기업코드·증자·사채 공시 받기(이어받기, 하루 한도에 걸리면 멈추고 내일 이어받음) $(date '+%H:%M')"; node 2q_dart_issue.js 2>&1; else echo "── DART_KEY 없음: 증자·사채 받기 건너뜀(결과는 '자료 없음'으로 나옴)"; fi; fi
  if [ "$BB" = 96 ]; then if [ -n "$DART_KEY" ]; then echo "── DART 한국 지분·자사주·무상증자·감자 공시 받기(이어받기, 하루 한도에 걸리면 멈추고 내일 이어받음, 처음이면 30~60분) $(date '+%H:%M')"; node 2t_dart_event.js 2>&1; else echo "── DART_KEY 없음: 지분·자사주 공시 받기 건너뜀(결과는 '자료 없음'으로 나옴)"; fi; fi
  if [ "$BB" = 65 ]; then if [ -n "$KIWOOM_APPKEY" ]; then echo "── 키움 한국 공매도 받기(ka10014, 이어받기) $(date '+%H:%M')"; node 2p_kiwoom_short.js 2>&1; elif [ -n "$KRX_COOKIE" ]; then echo "── KRX 한국 공매도 받기(이어받기) $(date '+%H:%M')"; node 2o_krx_short.js 2>&1; else echo "── 키움 키·KRX_COOKIE 없음: 공매도 받기 건너뜀(결과는 '자료 없음'으로 나옴)"; fi; fi
  if [ "$BB" = 91 ] || [ "$BB" = 93 ]; then echo "── SEC 재무 받기(주식 수 항목이 없는 옛 파일만 다시 받음, 처음이면 약 15분) $(date '+%H:%M')"; node 2d_sec.js 2>&1; fi
  if [ "$BB" = 72 ]; then echo "── 미국 내부자 거래 받기(SEC 일괄 파일, 받은 분기는 건너뜀, 처음이면 5~10분) $(date '+%H:%M')"; node 2r_insider.js 2>&1; fi
  if [ "$BB" = 66 ] || [ "$BB" = 67 ] || [ "$BB" = 68 ]; then if [ -n "$KIWOOM_APPKEY" ]; then echo "── 키움 한국 대차잔고·신용잔고율 받기(후보 종목·달만, 이어받기, 처음이면 약 1시간) $(date '+%H:%M')"; node 2s_kiwoom_kr.js 2>&1; else echo "── 키움 키 없음: 대차·신용 받기 건너뜀(결과는 '자료 없음')"; fi; fi
  if [ "$BB" = 16 ]; then echo "── 일봉 받기(이미 받은 종목은 건너뜀, 처음이면 10~20분) $(date '+%H:%M')"; node 2g_daily.js 2>&1; fi
  if [ "$BB" = 304 ]; then echo "── 일봉 받기(이미 받은 종목은 건너뜀, 처음이면 10~20분) $(date '+%H:%M')"; node 2g_daily.js 2>&1; fi
  if [ "$BB" = 305 ]; then echo "── 한국 일별 수급 받기(네이버, 이미 받은 종목은 건너뜀, 처음이면 30~60분) $(date '+%H:%M')"; NODE_USE_ENV_PROXY=1 node 2o_flow_daily.js 2>&1; fi
  if [ "$BB" = 17 ]; then echo "── 공매도 받기(FINRA 공개 파일, 이미 받은 달은 건너뜀, 처음이면 10~20분) $(date '+%H:%M')"; CONC=${SHORT_CONC:-12} node 2h_short.js 2>&1; fi
  if [ "$BB" = 18 ]; then echo "── 업종·S&P500 자료 받기(키 불필요, 이미 받은 것은 건너뜀) $(date '+%H:%M')"; node 2j_sp500.js 2>&1; node 2i_sic.js 2>&1; fi
  if [ "$BB" = 313 ] && [ ! -f data/sic.json ]; then echo "── 업종 자료 받기(키 불필요, 5~10분) $(date '+%H:%M')"; node 2i_sic.js 2>&1; fi
  case " 22 23 24 26 27 " in *" $BB "*) [ -f data/sic.json ] || { echo "── 업종 자료 받기"; node 2j_sp500.js 2>&1; node 2i_sic.js 2>&1; }; [ -d data/daily ] || { echo "── 일봉 받기"; node 2g_daily.js 2>&1; };; esac
  echo "── 묶음 $SN ${NAME[$B]} 시작 $(date '+%H:%M')"
  if { case "$B" in 306|307|308|309|310|311|312|313|314|316) run2005 "$B";; *) false;; esac; } || { [ "$B" = 315 ] && run315; } || { [ "$B" = 71 ] && run71; } || { [ "$B" = 50 ] && run50; } || { [ "$B" = 69 ] && run69; } || { [ "$B" = 97 ] && run97; } || { [ "$B" = 81 ] && run81; } || { [ "$B" = 98 ] && run98; } || { [ "$B" = 90 ] && run90; } || { [ "$B" = 84 ] && run84; } || { [ "$B" = 15 ] && run15; } || { [ "$B" = 28 ] && run28; } || { [ "$B" = 89 ] && node cmp86.js cmp88 > data/bt89.txt 2>&1; } || { [ "$B" = 88 ] && run88; } || { [ "$B" = 87 ] && node cmp86.js > data/bt87.txt 2>&1; } || { [ "$B" = 86 ] && run86; } || { [ "$B" = 85 ] && CFG28="기본:300:200:500 +10%:330:220:550 +20%:360:240:600 +30%:390:260:650 +40%:420:280:700 +50%:450:300:750 +60%:480:320:800 +70%:510:340:850 +80%:540:360:900 +90%:570:380:950 +100%:600:400:1000" run28; } || { [ "$B" = 61 ] && run61; } || { [ "$B" = 38 ] && node 2l_flow_naver.js > "data/exp_run_38.log" 2>&1; } || { case " 44 45 46 47 48 62 75 76 77 78 79 80 302 " in *" $BB "*) runold $BB;; *) false;; esac; } || { case " 51 52 53 54 55 56 57 58 59 60 " in *" $BB "*) runlegacy $BB;; *) false;; esac; } || { case " 15 28 38 44 45 46 47 48 50 71 75 69 81 51 52 53 54 55 56 57 58 59 60 90 97 98 306 307 308 309 310 311 312 313 314 315 " in *" $BB "*) false;; *) AD9="$BB" node 7_backtest.js > "data/exp_run_$B.log" 2>&1;; esac; }; then
    { echo; echo "================ 묶음 $SN · ${NAME[$B]} ================"; if [ "$B" = 84 ]; then cat data/cap_trace.txt; elif [ "$B" = 97 ]; then cat data/bt97.txt; elif [ "$B" = 81 ]; then cat data/bt81.txt; elif [ "$B" = 71 ]; then cat data/bt71.txt; elif [ "$B" = 50 ]; then cat data/bt50.txt; elif [ "$B" = 69 ]; then cat data/bt69.txt; elif [ "$B" = 98 ]; then cat data/bt98.txt; elif [ "$B" = 90 ]; then cat data/bt90.txt; elif [ "$B" = 15 ]; then cat data/bt15.txt; elif [ "$B" = 28 ] || [ "$B" = 85 ]; then cat data/bt28.txt; elif [ "$B" = 86 ]; then cat data/bt86.txt; elif [ "$B" = 87 ]; then cat data/bt87.txt; elif [ "$B" = 88 ]; then cat data/bt88.txt; elif [ "$B" = 89 ]; then cat data/bt89.txt; elif [ "$B" = 61 ]; then cat data/bt61.txt; elif [ "$B" = 38 ]; then cat data/flow_naver_cmp.txt; elif [ "$BB" -ge 51 ] && [ "$BB" -le 58 ]; then awk '/^## 점수가 기여했나/{a=1;next} a&&/^## /{p=1;a=0} /^## 체결 가정/{p=0} p' data/backtest.txt; elif [ "$BB" = 59 ]; then awk '/^## 3단계/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; elif [ "$BB" = 60 ]; then awk '/^## (걸어가며|설정|종목을 무작위|무작위 절반|4단계|5단계)/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; elif [ "$BB" = 48 ]; then cat data_2003/exp_run_48.log; elif { [ "$BB" -ge 44 ] && [ "$BB" -le 48 ]; } || [ "$BB" = 62 ] || [ "$BB" = 75 ] || [ "$BB" = 76 ] || [ "$BB" = 77 ] || [ "$BB" = 78 ] || [ "$BB" = 79 ] || [ "$BB" = 80 ]; then awk -v b="$BB" '$0 ~ "^## " b " "{p=1} /^## 체결 가정/{p=0} /^## ([0-9]+) /&&$0 !~ "^## " b " "{p=0} p' data_2003/backtest.txt; elif [ "$BB" = 302 ]; then awk -v b="$SN" '$0 ~ "^## 시험 " b " "{p=1} /^## 체결 가정/{p=0} p' data_2003/backtest.txt; elif [ "$BB" = 202 ] || [ "$BB" = 203 ] || [ "$BB" = 204 ] || [ "$BB" = 211 ] || [ "$BB" = 300 ] || [ "$BB" = 301 ] || [ "$BB" = 304 ] || { [ "$BB" -ge 305 ] && [ "$BB" -le 316 ]; }; then awk -v b="$SN" '$0 ~ "^## (확인 매수 후속 시험" b "-|시험 " b " )"{p=1} /^## 체결 가정/{p=0} p' "$([ "$BB" = 315 ] && echo data_1990 || echo data)/backtest.txt"; elif [ "$BB" = 63 ]; then awk '/^## (확인 매수 후속 63|63 )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; elif [ "$BB" = 64 ] || [ "$BB" = 65 ] || [ "$BB" = 71 ] ; then awk -v b="$BB" '$0 ~ "^## (확인 매수 후속 " b "|" b " )"{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; else awk '/^## (확인 매수 후속|9 검증|10 다른 전략|11 일관성|1[2-9]|[2-48][0-9] )/{p=1} /^## 체결 가정/{p=0} p' data/backtest.txt; fi; } >> "$OUT"
    echo "── 묶음 $SN 끝"; echo "DONE $B" >> "$ST"
  else
    { echo; echo "================ 묶음 $SN · ${NAME[$B]} — 실행 오류 ================"; tr '\r' '\n' < "data/exp_run_$B.log" | tail -8; [ "$B" = 15 ] && cat data/bt15.txt; } >> "$OUT"
    echo "── 묶음 $SN 실행 오류(data/exp_run_$B.log 마지막 줄을 결과에 적어 둠) — 다음 묶음으로 계속"
  fi
  SEC=$(( $(date +%s)-TB )); REC="$REC b$B=$SEC"
  DONE_N=$((DONE_N+1)); DONE_REAL=$((DONE_REAL+SEC))
  # 자료 만들기가 섞인 묶음(첫 실행에 오래 걸림)은 실측을 예상으로 쳐서 남은 예상이 부풀지 않게 함
  case " 15 28 44 50 61 69 71 81 85 86 88 90 96 97 98 144 315 " in *" $B "*) DONE_EXP=$((DONE_EXP+SEC));; *) DONE_EXP=$((DONE_EXP + $(prev_b $B)));; esac
  # 단계 진행 표시: 끝난 묶음의 실측/예상 비율로 남은 예상을 고침
  RATIO=$(awk -v r=$DONE_REAL -v e=$DONE_EXP 'BEGIN{ if(e<=0) print 1; else printf "%.3f", r/e }')
  LEFT=$(awk -v t=$EXP_TOT -v d=$DONE_EXP -v q=$RATIO 'BEGIN{ printf "%d", (t-d)*q }')
  NOW=$(date +%s)
  echo "■ 묶음 $SN 끝 ($DONE_N/$NB) · 지금 $(hm $NOW) · 이 묶음 $((SEC/60))분 $((SEC%60))초 · 남은 예상 $((LEFT/60))분 · 100% 예상 $(hm $((NOW+LEFT)))"
done
TOTAL=$(( $(date +%s)-T0 ))
echo FINISHED >> "$ST"
echo "$(date '+%Y-%m-%d %H:%M') exp@$WHERE total=$TOTAL$REC" >> "$RT"; tail -40 "$RT" > "$RT.tmp" && mv "$RT.tmp" "$RT"      # 실행 시간 기록(다음 예상에 씀)
{ echo; echo "================ 실행 시간 기록($WHERE) ================"; echo "이번 시험 전체 $((TOTAL/60))분 $((TOTAL%60))초 ·$REC (초)"; } >> "$OUT"
cat "$OUT"
# 클립보드 복사: Windows clip은 UTF-8 한글이 깨지므로 PowerShell Set-Clipboard(UTF-8로 읽기) 우선, 없으면 UTF-16으로 바꿔 clip에 넣음
if command -v powershell.exe >/dev/null 2>&1; then
  powershell.exe -NoProfile -Command "Get-Content -Raw -Encoding UTF8 'data/exp_result.txt' | Set-Clipboard" && echo "[결과를 클립보드에 복사했어요. 채팅에 붙여넣기 하세요. 너무 길면 data/exp_result.txt 파일을 열어 나눠 붙이세요]"
elif command -v clip >/dev/null 2>&1 && command -v iconv >/dev/null 2>&1; then
  { printf '\xff\xfe'; iconv -f UTF-8 -t UTF-16LE data/exp_result.txt; } | clip && echo "[결과를 클립보드에 복사했어요. 채팅에 붙여넣기 하세요]"
fi
echo "끝: $(date '+%H:%M')"
if [ "$PUSH" = 1 ] && [ "$WHERE" = pc ]; then
  mkdir -p result && cp data/exp_result.txt result/exp_result.txt && git -c core.safecrlf=false add result/exp_result.txt \
    && git commit -q -m "시험 결과 ($(date '+%Y-%m-%d %H:%M'), 묶음 ${BATCHES})" && git pull --rebase --autostash -q && git push -q \
    && echo "[결과를 올렸어요(result/exp_result.txt). Claude에게 '올렸어'라고 알려 주세요]" || echo "[결과 올리기 실패: 나중에 cd tools/learn && git add result && git commit -m 결과 && git push]"
fi
