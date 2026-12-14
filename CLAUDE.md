# 주식 점수 사이트
한국·미국 주식의 "월봉 10이평 돌파" 매수·매도 대상을 보여 주고, 크게 벌 돌파에 높은 점수를 매김. https://seilsci.github.io/stock-score (main push = 배포).

## 색인 (할 일 → 먼저 읽을 곳, 나머지는 읽지 않기)
| 하는 일 | 읽을 곳 |
|---|---|
| 새 계정·새 환경, 도구·비밀값 위치, 다른 저장소 | notes/00 |
| 매수·구매·판매·종목 범위·세금 규칙을 확인 | notes/13 (근거 01·02·05) |
| 점수 모델 | notes/03 |
| 매수·매도 시험(탈락 포함, 다시 하지 않기 전 확인) | notes/04, docs/EXP-ORDER.md |
| 세금·배당·현금 | notes/05 |
| 수급·외부 자료, 키움 자동 주문(멈춤·폰 Termux 안) | notes/06 |
| 해외 옛 기간 | notes/07 |
| 실행·PC 위치·진행 표시·실행 시간 | notes/08 |
| 화면·속도(받기 다시 시도·돌아오면 새로·글꼴) | notes/09 |
| AD9 묶음·시험 108·109(가장 김, 꼭 필요할 때만) | notes/10 |
| 자료 위치 기준 | notes/11 |
| household/·todo/·flight/ 화면 | household-ledger 저장소(여기 파일은 그쪽 build.py 결과라 직접 안 고침) |
| 긴 기록·검증 교훈 | docs/NOTES.md, docs/LESSONS-decoder.md |
(notes 12 = 옛 CLAUDE 원문)

## 방식 (6곳 공통 — 고치면 notes/00 저장소 지도의 6곳 모두)
- 한국어로 짧게, 숫자는 표, 시각은 KST(클라우드 date는 UTC → `TZ=Asia/Seoul date`). 남에게 설명할 글은 수치 뺀 불릿, 용어는 쉬운 말로. 스크린샷은 특이점(이상한 값·중복·옛 버전)부터 짚기.
- 폰 작업이 많음: 코드는 "어디를 고치세요" 말고 복붙용 풀코드(한 줄만 바뀌어도 그 함수 전체). 터미널 명령은 한 줄씩.
- 고를 게 있는 화면·디자인은 미리보기 그림으로 먼저 묻기. 형태를 정해 줬거나 고를 게 없으면 바로 하고 그림으로 보여 줌.
- main push는 미리 허락됨: 확인(문법·시험·화면 오류 0)한 변경은 묻지 않고 작업 브랜치 커밋·push → `git push origin HEAD:main`. 강제 push·기록 다시 쓰기 금지, 거절되면 `git fetch origin main && git merge --no-edit origin/main` 뒤 다시. 올린 뒤 배포 확인, 무엇을 올렸는지 알림.
- 먼저 물을 것: 되돌리기 어려운 일(서버 파일·시트 자료 지우기), 메일 발송처럼 바깥에 바로 닿는 변경. 사용자가 할 일은 방법만 안내.
- 긴 작업은 단계마다 "단계 끝 / 전체 n/N / 지금(KST) / 100% 예상"(일이 늘면 N을 늘림). 실수는 숨기지 말고 바로 알림.
- 속도·구조를 고칠 땐 이 사이트만 보지 말고 6곳에 이미 있는 방법부터 비교해 옮김(각 notes의 '하지 말 것' 먼저). 한 곳을 고치면 다른 곳에도 쓸 만한지 짚어 줌.
- 개인정보·키·시트 링크·금액은 저장소·외부 요청·채팅 출력에 넣지 않음, 비밀값은 묻지도 찍지도 않음. 새 페이지엔 화면 오류 상자.
- 이 저장소: 클라우드 실험 결과는 올리지 않음(result/는 PC 것만). 시트·bat처럼 사용자가 할 일은 올린 뒤 알림.
- 실험은 끝까지(시험할 수 있는 건 다, 가장 좋은 쪽), 코드는 다 끝낸 뒤 한꺼번에. 같은 데이터로 비교. 좋은 숫자는 먼저 의심(미래 정보·자료 오류·과적합). 탈락한 시험은 notes에 남겨 다시 안 함(번호표 docs/EXP-ORDER.md).
- 평가는 월 100만원 적립 시뮬레이션(연도별 수익률·누적, 비용·세금 반영). 건별 평균 수익은 안 씀.

## Apps Script
- apps-script/**를 main에 push → Actions(deploy-apps-script.yml, clasp)가 같은 웹 앱 주소로 새 버전 배포. 붙여넣기·배포 안내 안 함. `gh api repos/seilsci/stock-score/actions/runs?per_page=1`로 확인, 실패 때만 원인 + Code.gs 첨부.
- 수동: mode=check(편집기와 비교)·pull(편집기 → 저장소). 사용자가 편집기에서 고쳤으면 먼저 pull.
- Secrets(CLASPRC_JSON·SCRIPT_ID·DEPLOYMENT_ID) 값은 묻지도 찍지도 않음. 웹 앱 액세스는 "모든 사용자".

## 학습·시험은 PC에서만
- tools/learn/run.sh 전체 실행(학습·시뮬레이션)은 클라우드에서 절대 안 돌림(예외 없음). Claude는 코드 수정·결과 분석, 가벼운 한 줄 확인만.
- PC는 main을 git pull하므로 코드를 main에 올린 뒤 "stock_exp.bat(시험)/stock_learn.bat(학습)을 켜 주세요"라고만 안내(git pull·명령어 안내 안 함). 돌릴 묶음은 tools/learn/exp_batches.txt(공백 구분, 비우면 전부)에 적어 main에.
- stock_learn.bat = tools/learn/run_learn.bat(git pull && run.sh, 끝나면 result/ 자동 커밋·push, `--no-push`로 끔). PC 저장소 ~/stock-score.
- 진행 표시·실행 시간 기록(data/runtimes.txt, eta.js·plan.js) 규칙은 notes/08. 새 단계를 넣으면 plan.js names·run.sh mark도.
- apix 키는 ~/apix-key.txt(저장소 밖)에만, 로그·커밋에 안 찍히게. 개인정보·시트 링크도 저장소에 넣지 않음. PC의 Claude Code는 크레딧 한정(/model Sonnet, 필요한 부분만 읽기).

## 화면
- 새 페이지: 글꼴 줄(preconnect·preload, journal.html 머리 그대로 — theme.css는 12/14부터 글꼴을 안 부름)·화면 오류 상자(#scrErr).
- 자료 받기는 실패 때 1.5초 뒤 2번 더 + 원인·다시 불러오기 단추, 돌아오면 5분 지난 것만 새로(index getT·journal fetchJ, notes/09).

## 지금 (2026-12-15)
- 규칙 한 줄(자세히 notes/13): 월봉 10이평 돌파 후보 → 점수 상위 4종목 균등 구매 → 한국 6이평·미국 10이평 아래 유예 2달 등으로 판매. 현실 기대 연 +10~14%, 점수의 몫은 낙폭 줄이기. 2026-11부터 실제 구매는 tools/learn/pins.json에 고정.
- 자동 주문은 멈춤(키움 IP 제한·PC 켜 둠 문제). 방법만 남김: 폰 Termux로 tools/kiwoom 그대로, 밤 집 와이파이에서(notes/06 맨 아래, 아직 시작 안 함).
- PC 실행 대기(12/14 기준): 시험 108·109(exp_batches.txt = 108 109, notes/10).
- 12/14 한 일: 매매일지 받기 다시 시도·화면 크기 오류(09), 시험 107 결과(03), 다른 사이트 장점 옮기기(09), 가계부·할 일·항공권 화면 결과물.

## 기록 규칙 (토큰 아끼기, 6곳 공통)
- 이 파일은 세션마다 통째로 읽힘 → 규칙·지금 상태·색인만(60줄 안). 한 일·이유·수치는 색인의 notes 파일 맨 아래에 `- 날짜(KST): 무엇(사용자 "말")`, 새 주제는 다음 번호 파일 + 색인 한 줄. '지금'은 쌓지 말고 바꿔 씀.
- 읽기는 색인이 가리키는 파일만, 긴 파일은 grep으로 필요한 곳만. 같은 내용은 한 곳에만 적고 나머지는 가리킴. notes 맨 위 요약은 지금과 맞게. 옛CLAUDE원문은 평소 안 읽음.
