# 매수 신호 학습·시뮬레이션 — PC에서 돌리기 (Git Bash)

필요: Node 18 이상, Git Bash. 추가 설치 없음. (더블클릭: `run_learn.bat`)

```bash
cd stock-score
git pull
tools/learn/run.sh          # 0% → 100%, 끝나면 묻지 않고 결과를 올린 뒤 Enter로 닫기
```
- 단계(8): 종목 목록 → 월봉·첫날 가격·거시·금리·수급 받기 → 매수 신호·지표(+배당 받기) → 학습 → 여러 실험(기본 건너뜀, `EXPLORE=1`로 켬) → 타이밍·종목 점검 → 월 100만원 적립 시뮬(장부·사이트 숫자까지) → 올리기
- 받은 월봉은 `tools/learn/data/raw2`에 남아 다시 돌리면 빠름. 끊겨도 이어서.
- 시험으로 조금만: `LIMIT=600 tools/learn/run.sh` (안 올림). 안 올리려면 `--no-push`(기본은 묻지 않고 올림).
- 결과 `tools/learn/result/`: weights.json(점수 모델) · ledger·trades·divs·bars·bench.json(매매일지가 읽음) · site_stats.json·site_check.txt(사이트 숫자·점검) · report·check·backtest·traits·flow_out·runtimes.txt(보고) · explore.txt(켰을 때만 새로)
- 대상 범위: 넓은 목록(한국 전 종목 + 미국 3000)을 받고, 달마다 그때 시총 상위 코스피 330·코스닥 220·미국 550만 후보로(사이트와 같은 개수). 다른 방식으로 바꾸는 법은 run.sh 머리 주석.
- 비용·세금은 `costs.json`에서 고침(한국 수수료·연도별 거래세, 미국 수수료·환전·양도세).
- 정답 = 매수 신호 달 종가 → 매도 신호 달 종가 수익(log). 학습은 해마다 그해 1월 1일에 알던 정답만. 신호는 2003-01부터, 장부는 2005년부터(run.sh `MIN_YM`·`BT_START`).
- 야후 월봉은 `period1=2000&interval=1mo`(range=max는 오래된 종목을 3개월 간격으로 줘서 못 씀). 간격 검사 통과분만 저장.
- 주의: 지금 상장·시총 상위 종목만 대상 → 상장폐지 종목 없음, 결과 과장 가능. 방법끼리 비교가 더 믿을 만함.

## 시험 (`stock_exp.bat` = `run_exp.bat` → `git pull` 후 `exp.sh`)
- 돌릴 것은 `exp_batches.txt`에 적힌 **시험 번호**(번호표 `docs/EXP-ORDER.md`, Claude가 바꿔 올림 → 사용자는 bat만 켬). 직접이면 `tools/learn/exp.sh 108 109`. 번호를 안 적으면 옛 코드 1~28번만 돎.
- 차례: 없는 자료 받기(prep.sh) → 여건 점검·자료 지문 → 시험마다 `data/events.csv`(마지막 stock_learn 결과)로 → 결과 `data/exp_result.txt`(클립보드에도) → PC면 `result/exp_result.txt`로 저절로 올림(`--no-push`면 안 올림). 끊기면 다시 켜면 끝난 시험은 건너뛰고 이어서.
- 자료 받기·점검만: `exp_batches.txt`에 `prep` 한 단어. 빠르게: `AD8_HALVES=3`(절반 되풀이 횟수, 기본 6). 코드는 `ad9.js`(시험)·`7_backtest.js`(엔진).
- 한 시험이 오류여도 나머지는 계속 돌고 그 줄 끝에 `[오류: ...]`가 붙음. 묶음 전체가 죽으면 `data/exp_run_<n>.log` 마지막 줄이 결과 파일에 적힘.
- 각 시험 표 열: 전체·앞쪽(~2019)·뒤쪽(2020~) 연평균, 최대 낙폭, 절반 되풀이(종목을 무작위 절반씩 6번 뽑아 기준과 짝 비교한 평균·표준편차·이긴 비율). 9·10과 2의 25번은 따로 `## ...` 보고.
- **실행 시간 기록**: `stock_learn.bat`(`run.sh`)과 `stock_exp.bat`(`exp.sh`)은 끝날 때 실제 걸린 시간을 `data/runtimes.txt`에 `learn@pc`·`exp@pc` 줄로 남기고, 다음 실행의 "100% 예상 시각"에 같은 곳(pc/cloud)의 지난 실측만 씀(클라우드에서 돌리면 `@cloud`로 따로 기록). 학습은 `result/runtimes.txt`로 같이 올라가서 Claude가 볼 수 있음. 기록이 없으면 어림값.
  - 예상 계산은 `eta.js`: 같은 일을 반복하므로 시험은 묶음별 최근 3번 중앙값, 학습은 월봉 받기를 뺀 시간의 중앙값에 (새로 받을 월봉이 200개 넘을 때만) 지난 받기 시간을 더함. 한두 번 튄 값에 덜 흔들림.
