#!/bin/bash
# 가짜 자료로 새 시험 코드가 끝까지 도는지만 점검 (수치는 의미 없음, 클라우드용)
# 언제: 새 시험 코드를 넣은 뒤 PC에 넘기기 전 · 쓰는 법: 아래 · 통과 기준: '<코드> 0'
# 사용: bash tools/dev/smoke.sh <ad9 코드번호>   예) bash tools/dev/smoke.sh 305
# 결과: $TMPDIR/smoke_res.txt 에 "코드 종료코드 첫 오류줄", 전체 로그는 $TMPDIR/sm<코드>.log
n=$1; R=$(cd "$(dirname "$0")/../.." && pwd); T=${TMPDIR:-/tmp}/smoke; mkdir -p $T
[ -d $T/base ] || { mkdir -p $T/base && tar xzf "$R/tools/dev/fakedata.tgz" -C $T/base; }
d=$T/sm$n; rm -rf $d; cp -r $T/base/d $d
cd $R/tools/learn
STAGE3=0 STAGE4=0 STAGE5=0 STAGE6=0 STAGE7=0 STAGE8=0 STAGE9=0 STAGE10=0 STAGE11=0 STAGE12=0 STAGE13=0 STAGE14=1 AD8_HALVES=1 BT_START=2011 BT_START_YM=201101 BENCH_FROM=201101 FD_P1=1136073600 R97=4 R99=3 AD9_REAL=1 AD9=$n DATA=$d NODE_NO_WARNINGS=1 timeout 600 node 7_backtest.js > $T/sm$n.log 2>&1
rc=$?; echo "$n $rc $(grep -m1 -i 'Error' $T/sm$n.log | cut -c1-140)" | tee -a $T/smoke_res.txt
