---
name: stock-experiment
description: 주식 점수 사이트(stock-score)에서 매수·매도·점수 규칙 시험(백테스트)을 새로 만들어 PC에 넘기고, PC 결과(exp_result.txt)가 오면 카드·notes에 정리하는 절차. 사용자가 "~로 백테스트해보자", "~ 시험해줘", "이 규칙이면 어때?", "시험 결과 나왔어", "stock_exp 돌렸어", "결과 정리해줘", "채택할까?"처럼 규칙을 바꿔 보거나 시험 결과를 말하면 꼭 이 스킬을 씀. 화면만 고치는 일·키움 주문·가계부 화면에는 쓰지 않음.
---

# 주식 규칙 시험 만들기·결과 정리

시험은 PC에서만 돎. 클라우드는 코드를 만들고 끝까지 도는지만 가짜 자료로 확인함.
`tools/learn/run.sh`·`exp.sh`·`prep.sh` 실제 실행은 클라우드에서 하지 않음(예외 없음, CLAUDE.md). 키움 주문 도구도 실행하지 않음.

## 0. 하기 전에 — 이미 한 시험인지
- 같은 생각을 이미 시험해 탈락했으면 다시 하지 않음. 먼저 찾기:
  `grep -n "<핵심 낱말>" notes/04*.md notes/10*.md docs/EXP-ORDER.md backtest.html | cut -c1-200`
- "다시 하지 말 것"이라고 적힌 시험이면 사용자에게 그 결과(날짜·수치)를 짚어 주고, 조건이 달라졌을 때만 새로 함.
- 규칙 지금 상태는 notes/13. 좋은 숫자는 먼저 의심(미래 정보·자료 오류·소수 대박 거래 의존·과적합).

## 1. 번호 잡기 (다른 세션과 겹치기 쉬움)
- `git fetch -q origin main && git merge -q --no-edit origin/main` 먼저.
- `tail -2 tools/learn/exp_order.txt` → 줄 형식 `시험번호 코드 MM-DD_HH:MM 설명`. 새 시험 = 마지막 시험번호+1, 코드 = 마지막 코드+1(예 109·305 다음은 110·306).

## 2. 코드 넣기 (빠지기 쉬운 곳 6군데)
| 파일 | 넣을 것 |
|---|---|
| `tools/learn/ad9.js` | `if (on(<코드>)) { … }` 블록. 머리 주석 `// ═════ 시험 <번호>(코드 <코드>): 무엇·변형·자료` 형식. 기준 A(지금 규칙)와 같은 자료·같은 기간으로 비교, 반대·무작위 대조를 같이 넣음 |
| 같은 파일 1528줄 근처 큰 `if (on(35) \|\| … \|\| on(305) …)` | `\|\| on(<코드>)` 추가(빠지면 블록이 안 돎) |
| `tools/learn/exp.sh` 23줄 `declare -A NAME=(…)` | `[<코드>]="이름"` |
| 같은 파일 252줄 결과 뽑기 `elif … [ "$BB" = 305 ]` | 새 코드가 `## 시험 <코드>` 제목으로 찍으면 그 목록에 `\|\| [ "$BB" = <코드> ]` 추가(빠지면 결과 파일에 안 나옴) |
| `tools/learn/exp_order.txt` | `<번호> <코드> <MM-DD_HH:MM KST> 설명` |
| `docs/EXP-ORDER.md` 표 | `\| 번호 \| 코드 \| MM-DD HH:MM \| 이름 \|` |
- 새 자료가 필요하면 `tools/learn/preflight.js` 항목·`prep.sh` 목록에도. 확인은 `PREP_DRY=1 bash tools/learn/prep.sh "<코드>"`(받지 않고 찍기만).
- 새 단계를 run.sh에 넣었으면 plan.js names·run.sh mark도(notes/08).

## 3. 확인 (통과해야 올림)
1. `node --check tools/learn/ad9.js && bash -n tools/learn/exp.sh`
2. `bash tools/dev/smoke.sh <코드>` → 결과 줄 `<코드> 0 ` (종료 코드 0, 오류 없음). 수치는 가짜 자료라 의미 없음, 끝까지 도는지만 봄.
3. 카드를 미리 넣었으면 `node tools/check_page.js`

## 4. PC에 넘기기
- `tools/learn/exp_batches.txt`를 새 시험번호만(공백 구분)으로 바꿈.
- 작업 브랜치 커밋·push → main(거절되면 fetch·merge 뒤 다시, 강제 push 금지).
- 사용자에게: "stock_exp.bat을 켜 주세요"만(git pull·명령어 안내 안 함). 무엇을 시험하는지 쉬운 말 불릿 2~3줄과 예상 시간.

## 5. 결과가 오면
- PC가 `tools/learn/result/exp_result.txt`를 올림 → `git fetch`·merge 뒤 그 시험 부분만 읽음(`grep -n "묶음 <번호>" …`).
- 판단: 기준 A 대비 전체·앞/뒤 기간·낙폭·절반 되풀이 이긴 비율을 같이 봄. 소수 종목을 빼면 사라지는 이득·들쭉날쭉한 곡선은 채택하지 않음. 평가는 월 100만원 적립 시뮬레이션(건별 평균 수익은 안 씀).
- 사용자에게 표로: 변형별 연평균·낙폭·기준 대비, 결론(채택/채택 안 함/보류) 한 줄. 채택은 사용자가 정함.
- 기록:
  - `backtest.html`: 카드 한 장 `<div class="bt-x ok|info|same|hold">…<i class="bt-n">번호</i>제목</strong><span>MM-DD · 요약</span><b>결론</b></div>`, 머리 줄 "시험 n번 · 채택 n · 탈락 n" 숫자도 → `node tools/check_page.js`
  - notes/04(규칙 시험) 또는 notes/10(AD9 묶음) 맨 아래 `- 날짜(KST): 무엇(사용자 "말")` + "다시 하지 말 것"(탈락이면)
  - 채택이면 규칙 코드·notes/13·CLAUDE.md '지금' 한 줄도 바꾸고 사용자에게 "stock_learn.bat을 켜 주세요"
- `exp_batches.txt`는 다음 시험 때 바꿈(비우면 전부 돎 — 비워 두지 말 것).

## 하지 말 것
- 클라우드에서 run.sh·exp.sh·prep.sh 실제 실행, 클라우드 결과를 result/에 올리기.
- 두 종목(예 삼성전자·SK하이닉스)을 맞추려고 규칙 바꾸기(과적합, notes/04).
- 대박 거래를 빼는 시험(사용자 지시로 안 함).
- 키·개인정보·금액을 저장소·채팅에.
