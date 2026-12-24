# 주식 점수 사이트
한국·미국 주식의 "월봉 10이평 돌파" 매수·매도 대상을 보여 주고, 크게 벌 돌파에 높은 점수를 매김. https://seilsci.github.io/stock-score (main push = 배포).

## 색인 (할 일 → 먼저 읽을 곳, 나머지는 읽지 않기)
| 하는 일 | 읽을 곳 |
|---|---|
| 새 계정·새 환경, 권한·키·저장소 요청(보낼 말 그대로 = 요청 카드), 비밀값 얻는 곳, 다른 저장소·도구 찾기, 스킬 목록 | notes/00 |
| 매수·구매·판매·종목 범위·세금 규칙을 확인 | notes/13 (근거 01·02·05) |
| 점수 모델 | notes/03 |
| 매수·매도 시험(탈락 포함, 다시 하지 않기 전 확인) | notes/04, docs/EXP-ORDER.md · 손실 줄이기 111~119는 notes/15-손실줄이기-시험.md · 새 시험 절차는 스킬 stock-experiment |
| 세금·배당·현금 | notes/05 |
| 수급·외부 자료, 키움 자동 주문(멈춤·폰 Termux 안) | notes/06 |
| 해외 옛 기간 | notes/07 |
| 실행·PC 위치·진행 표시·실행 시간 | notes/08 |
| 화면·속도(받기 다시 시도·돌아오면 새로·글꼴) | notes/09 |
| AD9 묶음·시험 108·109(가장 김, 꼭 필요할 때만) | notes/10 |
| 자료 위치 기준 | notes/11 |
| 도구 목록(점검·미리보기·Lighthouse·가짜 자료 점검·받기 도구)·이어받기 체크리스트 | notes/14 |
| 긴 기록·검증 교훈 | docs/NOTES.md, docs/LESSONS-decoder.md |
(notes 12 = 옛 CLAUDE 원문)

## 방식 (7곳 공통: household-ledger(가계부·할일)·stock-score(주식점수)·galaxy-ko(순위컷)·decoder-helper(디코더)·seilsci-homepage(세일과학 홈페이지)·flight-tracker(항공권)·seilsci.github.io(커밋 기록) — household-ledger에서 고치고 `python3 tools/dev/common_sync.py --apply`)
- 한국어로 짧게(생각·중간 설명도), 숫자는 표. 시각은 모두 KST(클라우드 date는 UTC → `TZ=Asia/Seoul date`, 화면엔 KST 표시). 남에게 줄 글은 수치 뺀 쉬운 말 불릿. 스크린샷은 특이점(이상한 값·중복·옛 버전)부터.
- 폰 작업이 많음: 코드는 복붙용 풀코드(바뀐 함수 전체), 터미널 명령은 한 줄씩.
- 고를 게 있는 화면·디자인은 미리보기 그림으로 먼저 묻고, 고를 게 없으면 바로 하고 그림으로 보여 줌.
- main push는 미리 허락됨: 확인(문법·시험·화면 오류 0)한 변경은 작업 브랜치 → `git push origin HEAD:main`. 강제 push·기록 다시 쓰기 금지, 거절되면 `git fetch origin main && git merge --no-edit origin/main` 뒤 다시. 올린 뒤 배포 확인·알림. 태그를 달라고 하면 같은 이름의 브랜치로(클라우드는 태그를 못 올림) — 표시용이라 새 커밋·지우기 금지.
- 먼저 물을 것: 되돌리기 어려운 일(서버 파일·시트 자료 지우기)·메일 발송처럼 바깥에 바로 닿는 변경. 말하지 않은 기능은 만들지 않고, 필요해 보이면 끝 보고에 한 줄로만(2026-12-23 사용자). 사용자가 할 일은 방법만. 권한·키·저장소가 필요하면 notes/00 '요청 카드' 그대로(안 되면 다음 칸, 새로 겪은 건 카드에 한 줄).
- 긴 작업은 단계마다 "단계 끝 / 전체 n/N / 지금(KST) / 100% 예상", 글마다 맨 앞에 'n/N · 하는 중: 번호(이름)'(같이 하는 번호는 다). 실수는 숨기지 말고 바로 알림.
- 속도·구조를 고칠 땐 7곳에 이미 있는 방법부터 비교해 옮기고(각 notes '하지 말 것' 먼저), 다른 곳에도 쓸 만한지 짚어 줌.
- 새 기능은 '같이 멈추는지'로 가름: 권한·자동 실행이 다르면 스크립트를 따로(시트는 그대로, 시트 ID로 그 탭만), 같은 자료면 파일만 나눔. 다시 쪼개기는 엉뚱한 데가 자주 깨질 때만.
- 새로 만들 때(고칠 때도 똑같이 — 코드·도구·스킬·훅 모두, 10곳 같은 글): 2026-12 구조변경의 골격이라 꼭 지킴(2026-12-24 사용자 "그 이후로도 지켜야 의미가 있는거니까"). ① 구조: 업무일지(seil-ledger-appscript) 구조를 지킴 = 읽기 → 검사 → 계산 → 쓰기로 역할을 나누고, 새 함수는 그 역할의 파일에 ② 읽고 쓰기: 한 번에 읽고 한 번에 씀(bulk read/write, 시트는 요청 하나에 읽기 1번·쓰기 1번), 더 필요하면 코드에 까닭을 적음 ③ 속도: 처음 만들 때부터 빠르게(독립 일은 동시에·조건 기다림), 재 보고 정함 ④ 주석: 만들고 나면 꼭 달기(하는 일과 까닭). 도구는 파일 머리에 언제 썼나·쓰는 법·통과 기준 ⑤ 먼저 찾기: 같은 일을 하는 공통 함수·도구가 있으면 새로 만들지 않고 씀(함수는 household-ledger notes/16 공통 함수표, 도구는 notes/00 3 find_tool), 두 곳 이상에서 쓰면 공통으로 옮김 ⑥ 전후 비교: 시험과 함께 만들고, 고친 뒤 결과가 전과 같은지 시험으로 확인 ⑦ 같이 정리: 설명 문서(CLAUDE.md·notes)를 같은 커밋에서 고치고, 안 쓰게 된 것은 그때 지움 ⑧ 먼저 묻기: 구조 자체를 바꿀 때는 먼저 여쭤봄. ①②④를 어긴 새 코드는 올리기 전 점검(shape.js)이 막음, 꼭 필요하면 그 자리에 까닭을 적음. 스킬은 같은 틀(언제 → 확인할 것 → 순서 → 끝난 뒤 검사)로 짧게, 실제 일은 공통 도구를 부름. 도구는 도구 폴더(tools/, 홈페이지는 notes/tools/)에, 일회용은 저장소 밖.
- 개인정보·키·시트 링크·금액은 저장소·외부 요청·채팅에 넣지 않고, 비밀값은 묻지도 찍지도 않음. 새 페이지엔 화면 오류 상자.
- 이 저장소: 클라우드 실험 결과는 올리지 않음(result/는 PC 것만). 시트·bat처럼 사용자가 할 일은 올린 뒤 알림.
- 실험은 끝까지(시험할 수 있는 건 다, 가장 좋은 쪽), 코드는 다 끝낸 뒤 한꺼번에. 같은 데이터로 비교. 좋은 숫자는 먼저 의심(미래 정보·자료 오류·과적합). 탈락한 시험은 notes에 남겨 다시 안 함(번호표 docs/EXP-ORDER.md).
- 평가는 월 100만원 적립 시뮬레이션(연도별 수익률·누적, 비용·세금 반영). 건별 평균 수익은 안 씀.

## Apps Script
- 서버 = 역할별 파일 apps-script/(main 들어오는 곳 · config 종목 범위·칸 이름 · us_etf 미국 ETF 목록 · market 시세 받기 · signal 신호 · score 점수 · update 하루 한 번 갱신 · site 사이트 답 · live 지금 값 · journal 내 일지 · order 주문 알림) + apps-common/(공통 5개, 원본은 household-ledger → 여기서 고치지 않음). 파일마다 맨 위 ROLE·RULES부터, 새 함수는 역할이 맞는 파일에. 시험 `node tools/test/same_result.js - stock`·`node tools/test/gs_check.js`(push 전 훅이 저절로).
- main push → Actions(deploy-apps-script.yml → tools/deploy/gas.js, 업무일지까지 여섯 서버 공통)가 같은 웹 앱 주소로 새 버전을 올리고 불러 확인, 안 되면 앞 판으로 되돌림. 붙여넣기·배포 안내 안 함. `gh api repos/seilsci/stock-score/actions/runs?per_page=1`로 확인. 수동: mode=check(지금 버전 번호·편집기와 비교)·pull(편집기 → 저장소)·back(주식=버전 → 그 버전으로 되돌림). 편집기에서 고친 것이 있으면 배포가 멈춤 → 먼저 pull. Secrets는 CLASPRC_JSON·SCRIPT_ID·DEPLOYMENT_ID. 웹 앱 액세스는 "모든 사용자".

## 학습·시험은 PC에서만
- tools/learn/run.sh 전체 실행(학습·시뮬레이션)은 클라우드에서 절대 안 돌림(예외 없음). Claude는 코드 수정·결과 분석, 가벼운 한 줄 확인만.
- PC는 main을 git pull하므로 코드를 main에 올린 뒤 "stock_exp.bat(시험)/stock_learn.bat(학습)을 켜 주세요"라고만 안내(git pull·명령어 안내 안 함). 돌릴 묶음은 tools/learn/exp_batches.txt(공백 구분, 꼭 적음 — 비우면 옛 코드 1~28번만 돎)에 적어 main에.
- stock_learn.bat = tools/learn/run_learn.bat(git pull && run.sh, 끝나면 result/ 자동 커밋·push, `--no-push`로 끔). PC 저장소 ~/stock-score. 진행 표시·실행 시간 기록(data/runtimes.txt, eta.js·plan.js) 규칙은 notes/08. 새 단계를 넣으면 plan.js names·run.sh mark도.
- apix 키는 ~/apix-key.txt(저장소 밖)에만, 로그·커밋에 안 찍히게. PC의 Claude Code는 크레딧 한정(/model Sonnet, 필요한 부분만 읽기).

## 화면
- 새 페이지: 글꼴 줄(preconnect·preload, journal.html 머리 그대로 — theme.css는 12/14부터 글꼴을 안 부름)·맨 앞 공통 코드 자리(`/*@common err,ver,num,esc,txt,chk */`, backtest.html 4째 줄 꼴 — 구역 이름만 고르면 page_ver.py가 채움. 오류 상자·다시 시도·새 판·쉼표·그래프 고르기 원본은 household-ledger tools/pages/common.js라 여기서 안 고침). 두 쪽 이상이 같이 쓰는 이 저장소 코드(점수 풀이·설명 나무 score, 큰 자료 잘라 쓰기 cut, 글자 txt, 색 css, 새 판 확인 켜기 chk)는 tools/pages/local.js에만(서버 score.gs와 같은지 `node tools/test/score_same.js`).
- 페이지·공용 js·css를 고치면 커밋 전 `python3 tools/pages/page_ver.py index.html journal.html backtest.html`(공통 코드·판 번호 → 열린 화면이 새 판으로, pages.js가 검사). 새 페이지엔 맨 끝 새 판 확인 줄(`verOn(PB)`, index.html 것 그대로)도.
- 자료 받기는 실패 때 1.5초 뒤 2번 더 + 원인·다시 불러오기 단추, 돌아오면 5분 지난 것만 새로(index getT·journal fetchJ, notes/09).

## 지금 (2026-12-24)
- 규칙 한 줄(자세히 notes/13): 월봉 10이평 돌파 후보 → 점수 상위 4종목 균등 구매 → 한국 6이평·미국 10이평 아래 유예 2달 등으로 판매. 현실 기대 연 +10~14%. 2026-11부터 실제 구매는 tools/learn/pins.json에 고정.
- 자동 주문 멈춤(방법만 notes/06 맨 아래). 시험 110~119 끝(2026-12-24 PC): 110 채택 안 함(notes/04 맨 아래), 111~119는 지금 규칙을 바로 바꿀 만큼 확실한 것 없음 — 손실을 줄인다면 1순위 '통장 셋을 석 달에 한 번씩 번갈아 사기', 채택은 사용자 결정 대기(notes/15 맨 위·맨 아래). exp_batches.txt는 다음 시험 때 바꿈. 108·109는 채택 안 함(notes/10).
- 서버·화면·도구 구조변경과 최적화 끝(2026-12): 바꾼 것·속도 전후·지운 것·되돌리는 법은 household-ledger notes/17. 시트 탭은 한국·미국·로그·내일지 4개뿐(모두 코드가 씀).

## 기록 규칙 (토큰 아끼기, 7곳 공통)
- 이 파일은 세션마다 통째로 읽힘 → 규칙·지금 상태·색인만(60줄 안). 한 일·이유·수치는 색인의 notes 맨 아래 `- 날짜(KST): 무엇(사용자 "말")`, 새 주제는 다음 번호 파일 + 색인 한 줄. '지금'은 쌓지 말고 바꿔 씀(현재 상태·가리키는 줄만).
- 읽기는 색인이 가리키는 파일만, 긴 파일은 grep으로. 같은 내용은 한 곳에만 적고 나머지는 가리킴. notes 맨 위 요약은 지금과 맞게. 옛CLAUDE원문은 평소 안 읽음.
- 커밋마다 그 커밋에서 한 일을 notes/작업기록.md 맨 아래에 `- YYYY-MM-DD HH:MM(KST): 한 일 요약(사용자 "말")` 한 줄로 적어 같은 커밋에 넣음(저장소마다 한 파일, 쌓기만·고치지 않음, 자동 커밋은 빼고). 이유·수치는 주제별 notes에(2026-12-18 사용자 "무언가 커밋을 하면 그때 한일을 요약해서 별도 파일에 기록을 날짜와 함께 남겨줘").
