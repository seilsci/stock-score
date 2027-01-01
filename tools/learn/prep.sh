#!/usr/bin/env bash
# 시험 준비물 미리 받기(2026-12-08): exp.sh가 돌릴 묶음 앞에서 한 번 실행. 이미 있으면 건너뜀(이어받기), 실패해도 멈추지 않고 어떤 시험이 영향받는지 적음.
# 언제: 시험을 돌리기 바로 전(exp.sh가 부름) · 쓰는 법: 아래 · 통과 기준: 못 받은 자료가 있으면 어느 시험이 영향받는지 적음
# 사용: prep.sh "<돌릴 묶음 코드들>"   (exp.sh가 넘김)
cd "$(dirname "$0")" || exit 1
CODES=" $1 "; has(){ case "$CODES" in *" $1 "*) return 0;; esac; return 1; }; anyof(){ for c in "$@"; do has "$c" && return 0; done; return 1; }
say(){ echo "── 준비: $* $(date '+%H:%M')"; }
if [ -n "$PREP_DRY" ]; then node(){ echo "[모의] node $*"; }; bash(){ echo "[모의] bash $*"; }; fi      # PREP_DRY=1: 받지 않고 무엇을 받을지만 찍음(점검용)
LOST=""   # 못 받아서 영향받는 것 목록
# 1) 바탕 자료(stock_learn이 만드는 것): 없으면 stock_learn(run.sh)부터 — 오래 걸림, 받기·학습·events 만들기
if [ ! -f data/events.csv ] || [ ! -d data/raw2 ]; then say "바탕 자료(events·월봉)가 없어 stock_learn(run.sh --no-push)을 먼저 돌립니다(오래 걸림)"; bash ./run.sh --no-push || LOST="$LOST [바탕 자료 못 만듦: 모든 시험이 빠짐]"; fi
# 2) 작은 바탕 자료: 지수 비교·금리·배당·첫날 가격·거시
[ -f data/bench.json ] || { say "지수 비교 자료"; node 8b_bench.js >/dev/null 2>&1 || LOST="$LOST [지수 비교 자료: 지수·남는 현금 시험]"; }
grep -q dgs10d data/rates.json 2>/dev/null || { say "미국 금리"; node 2e_rates.js 2>&1 | tail -1 || LOST="$LOST [금리]"; }
[ -d data/div ] || { say "배당(처음이면 10분 안팎)"; node 2f_div.js 2>&1 | tail -1 || LOST="$LOST [배당: 새 규칙 시험]"; }
{ [ -d data/first ] && [ -f data/eom/_cal.json ]; } || { say "월별 첫날 가격·매매 시점 값(미국 종목을 다시 받음, 처음이면 10~20분)"; node 2c_firstday.js 2>&1 | tail -1 || LOST="$LOST [첫날 가격]"; }
[ -f data/macro.json ] || { say "거시 자료"; node 2b_macro.js 2>&1 | tail -1 || true; }
# 3) 한국 수급: 거의 모든 현재 규칙 시험의 기준이 이 자료로 '같은 방향 수급 거르기'를 함 → 없으면 기준값이 달라지므로 가장 중요
say "한국 수급 최근 달 채우기(네이버, 로그인 불필요, 이어받기)"; node 2m_flow_naver.js 2>&1 | tail -2
if [ ! -d data/krx_flow ] || [ -z "$(ls data/krx_flow 2>/dev/null | head -1)" ]; then
  if [ -n "$KRX_COOKIE" ]; then say "KRX 수급 받기(이어받기, 막히면 멈춤)"; node 2k_flow.js 2>&1 | tail -3; fi
  if [ -z "$(ls data/krx_flow 2>/dev/null | head -1)" ]; then LOST="$LOST [★한국 수급 자료 없음(KRX_COOKIE 필요): 수급 거르기가 빠진 기준으로 돌아 숫자가 평소와 달라짐]"; fi
fi
# 4) 옛 기간 자료(2005~): 시험 44~47·62·75~80과 옛 기간 새 규칙 묶음
if anyof 44 45 46 47 48 62 302 75 76 77 78 79 80 144 145 146 147; then [ -f data_2003/eom/_cal.json ] || { say "옛 기간 자료 data_2003 만들기(처음이면 오래 걸림)"; bash ./mk_data2003.sh >/dev/null 2>&1 || LOST="$LOST [data_2003 못 만듦: 옛 기간 시험 44~48·62·75~80]"; }; fi
# 4-0) 비교 지수의 배당·비용(2027-01-02, 지수도 우리와 같은 수수료·세금으로 견줌): 그 전에 만든 자료 폴더면 더함
for d in data data_2003; do [ -f $d/bench.json ] && ! grep -q '"costs"' $d/bench.json && { say "비교 지수의 배당·비용 더하기($d)"; node 8b_bench.js --div $d/bench.json >/dev/null 2>&1 || LOST="$LOST [$d 지수 비용: 지수 비교가 비용 없이 나옴]"; }; done
has 302 && [ -d data_2003 ] && [ ! -f data_2003/etf/_div.json ] && { say "채권·금 ETF 배당"; DATA=$PWD/data_2003 node 2n_etf.js 2>&1 | tail -1; }
# 4-1) 채권·금 ETF 월봉: 시험 116(코드 312)과 그 결과를 이어 쓰는 118 — data/etf나 data_2003/etf 가운데 하나만 있으면 됨
if anyof 312 314 && [ ! -f data/etf/TLT.json ] && [ ! -f data_2003/etf/TLT.json ]; then say "채권·금 ETF 월봉(1분 안팎)"; node 2n_etf.js 2>&1 | tail -1; [ -n "$PREP_DRY" ] || [ -f data/etf/TLT.json ] || LOST="$LOST [채권·금 ETF: 시험 116의 채권·금 규칙이 건너뛰어짐]"; fi
has 315 && [ ! -f data_1990/events.csv ] && say "시험 119는 옛 미국 자료(data_1990)를 그 묶음 앞에서 만듦(처음이면 20~30분)"
# 5) 키가 필요한 것: 자동으로 받을 수 없음 → 환경 변수가 없으면 어떤 시험이 빠지는지만 적음(키 넣는 법: Windows 환경 변수 → 사용자 변수)
anyof 64 94 96 && [ -z "$DART_KEY" ] && LOST="$LOST [DART_KEY 없음: 시험 64·94·96 한국 DART 시험 빠짐 → opendart.fss.or.kr 무료 키를 Windows 사용자 환경 변수 DART_KEY에]"
anyof 65 66 67 68 && [ -z "$KIWOOM_APPKEY" ] && [ -z "$KRX_COOKIE" ] && LOST="$LOST [KIWOOM_APPKEY(또는 KRX_COOKIE) 없음: 시험 65~68 한국 공매도·대차·신용·프로그램매매 빠짐]"
# 6) 해외 시험 자료(97·81·69·98·71·50)와 일봉·공매도·업종·내부자·SEC는 exp.sh가 그 묶음 앞에서 직접 받음
echo "── 준비 끝 $(date '+%H:%M')"
if [ -n "$LOST" ]; then echo "── 준비 못 한 것:$LOST"; echo "##### 준비 못 한 것:$LOST" >> "${PREP_OUT:-/dev/null}"; else echo "── 준비물 모두 있음"; fi
