# 주식 점수 사이트
한국·미국 주식의 "월봉 10이평 돌파" 매수·매도 대상을 보여 주고, 크게 벌 돌파에 높은 점수를 매김. https://seilsci.github.io/stock-score (main push = 배포).

## 색인 (할 일 → 먼저 읽을 곳, 나머지는 읽지 않기)
| 하는 일 | 읽을 곳 |
|---|---|
| 매수·구매·판매·종목 범위·세금 규칙을 확인 | notes/13 (근거 01·02·05) |
| 점수 모델 | notes/03 |
| 매수·매도 시험(탈락 포함, 다시 하지 않기 전 확인) | notes/04, docs/EXP-ORDER.md |
| 세금·배당·현금 | notes/05 |
| 수급·외부 자료 | notes/06 |
| 해외 옛 기간 | notes/07 |
| 실행·PC 위치·진행 표시·실행 시간 | notes/08 |
| 화면·속도 | notes/09 |
| AD9 묶음(가장 김, 꼭 필요할 때만) | notes/10 |
| 자료 위치 기준 | notes/11 |
| 긴 기록·검증 교훈 | docs/NOTES.md, docs/LESSONS-decoder.md |
(notes 12 = 12/14 이전 CLAUDE 원문, 평소 안 읽음. 새 작업은 해당 notes 끝에 날짜와 함께, 새 주제는 다음 번호로 만들어 위 표에 추가.)

## 방식
- 한국어로 짧게, 숫자는 표. 남에게 설명할 글은 수치 뺀 불릿. 스크린샷의 특이점을 짚어 줌.
- 시각은 항상 KST(클라우드 date는 UTC → `TZ=Asia/Seoul date`).
- 폰 작업이 많음: 코드는 복붙용 풀코드(특히 Apps Script), 파일로 주지 않음.
- 디자인: 안이 여러 개면 미리보기 그림으로 묻고, 안이 하나뿐(정확히 요청한 문구·버튼 등)이면 바로 main에 올린 뒤 그림으로 보여 줌.
- 확인(문법·시험)한 변경은 묻지 않고 main(작업 브랜치 → 빨리감기, 강제 push·기록 다시 쓰기 금지). 클라우드 실험 결과는 올리지 않음(result/는 PC 것만). 시트·bat처럼 사용자가 할 일은 올린 뒤 알림.
- 긴 작업은 단계마다 "단계 끝 / 전체 n/N / 지금 / 100% 예상"(일이 늘면 N을 늘려 이어 감).
- 실험은 끝까지(시험할 수 있는 건 다, 가장 좋은 쪽), 코드는 다 끝낸 뒤 한꺼번에. 같은 데이터로 비교. 탈락한 시험은 notes에 남겨 다시 안 함(번호표 docs/EXP-ORDER.md).
- 평가는 월 100만원 적립 시뮬레이션(연도별 수익률·누적, 비용·세금 반영). 건별 평균 수익은 안 씀.

## 일하는 방식 (이 사용자와의 호흡, 새 계정도 그대로)
- 말: 설명·보고·화면에 보이는 생각까지 한국어. 결과부터 한두 줄, 비교·수치는 표, 시각 KST. 오래 걸리면 한 줄로 지금 하는 일을 알림. 못 한 것·가정은 숨기지 않고 한 줄로 밝힘(시험 안 했으면 안 했다고).
- 요청 해석: 사용자는 폰·PC 스크린샷에 짧게 지시함("이건 아니지", "오른쪽 맨아래로"). 스크린샷의 배치를 읽어 의도를 추론하고 되묻지 않고 바로 고침. 되돌리기 어렵거나 해석이 둘로 갈리는 것만 짧게 묻기. 한 번에 한 요청씩 끝까지.
- 끝까지 한 번에: 고침 → 빌드 → 실제 파일로 시험(Playwright, pageerror 0, 폰·PC 폭 둘 다) → notes에 날짜와 함께 기록 → main 푸시 → 배포 성공 확인 → "1~2분 뒤 새로고침" 포함해 보고.
- 푸시: `git push -q -u origin <작업브랜치> && git fetch -q origin main && git merge-base --is-ancestor FETCH_HEAD HEAD && git push -q origin HEAD:main`(빨리감기만, 강제 push 금지). main에 다른 커밋이 있으면 먼저 `git fetch -q origin main && git merge -q --no-edit origin/main`. 커밋 메시지는 한국어 한 줄 + 시스템이 주는 Co-Authored-By·Claude-Session 줄.
- 기록: 규칙이 바뀌면 이 파일, 한 일·이유는 해당 notes 끝에 날짜와 함께. 새 계정으로 옮길 때 이 파일과 notes/만 읽어도 이어 가도록 쓸 것.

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

## 지금 규칙 한 줄 요약(자세히 notes/13)
- 월봉 10이평 돌파 후보 → 점수 상위 4종목 균등 구매 → 한국 6이평·미국 10이평 아래 유예 2달 등으로 판매. 현실 기대 연 +10~14%, 점수의 몫은 낙폭 줄이기. 2026-11부터 실제 구매는 tools/learn/pins.json에 고정. 새 페이지엔 화면 오류 상자(#scrErr).

## 기록 보관
여기엔 규칙·현재 상태만. 한 일·결과·이유는 notes/ 주제 파일 끝에 날짜와 함께(규칙이 바뀌면 이 파일과 notes/13도).
