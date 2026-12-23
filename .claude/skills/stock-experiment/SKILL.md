---
name: stock-experiment
description: 주식 점수 사이트(stock-score)에서 매수·매도·점수 규칙 시험(백테스트)을 새로 만들어 PC에 넘기고, PC 결과(exp_result.txt)가 오면 카드·notes에 정리하는 절차. 사용자가 "~로 백테스트해보자", "~ 시험해줘", "이 규칙이면 어때?", "시험 결과 나왔어", "stock_exp 돌렸어", "결과 정리해줘", "채택할까?"처럼 규칙을 바꿔 보거나 시험 결과를 말하면 꼭 이 스킬을 씀. 화면만 고치는 일·키움 주문·가계부 화면에는 쓰지 않음.
---

# 주식 규칙 시험 만들기·결과 정리

## 언제
규칙을 바꿔 보는 시험을 만들 때, PC 결과가 왔을 때(결과 정리는 같은 폴더의 `detail.md`). 시험은 PC에서만 돎 — 클라우드는 코드를 만들고 가짜 자료로 끝까지 도는지만 봄(run.sh·exp.sh·prep.sh·키움 도구는 실행하지 않음).

## 확인할 것
- 이미 한 시험인가: `grep -n "<핵심 낱말>" notes/04*.md notes/10*.md docs/EXP-ORDER.md backtest.html | cut -c1-200`. 탈락했으면 그 결과(날짜·수치)를 짚어 주고, 조건이 달라졌을 때만 새로 함.
- 지금 규칙은 notes/13. 대박 거래를 빼는 시험·두 종목에 맞춘 규칙은 하지 않음(notes/04).
- main을 합친 뒤 번호를 잡음(다른 세션과 겹치기 쉬움): `tail -2 tools/learn/exp_order.txt` → 새 시험 = 마지막 시험번호+1, 코드 = 마지막 코드+1.

## 순서
1. 코드 넣기 — 빠지기 쉬운 여섯 곳(앞 시험 코드로 찾음: `grep -n "305" tools/learn/ad9.js tools/learn/exp.sh | cut -c1-160`):

| 곳 | 넣을 것 |
|---|---|
| `tools/learn/ad9.js` 맨 아래 | `if (on(<코드>)) { … }`, 머리 주석 `// ═════ 시험 <번호>(코드 <코드>): 무엇·변형·자료`. 기준 A(지금 규칙)와 같은 자료·기간으로, 반대·무작위 대조도 |
| 같은 파일의 큰 `if (on(35) \|\| … )` | `\|\| on(<코드>)`(빠지면 블록이 안 돎) |
| `tools/learn/exp.sh`의 `NAME=(…)` | `[<코드>]="이름"` |
| 같은 파일의 결과 뽑기 줄 | 새 코드가 `## 시험 <코드>` 제목으로 찍으면 그 목록에(빠지면 결과 파일에 안 나옴) |
| `tools/learn/exp_order.txt` | `<번호> <코드> <MM-DD_HH:MM KST> 설명` |
| `docs/EXP-ORDER.md` | 표 한 줄(같은 번호·코드·시각·이름) |

2. 새 자료가 필요하면 `tools/learn/preflight.js` 항목·`prep.sh` 목록에도 → `PREP_DRY=1 bash tools/learn/prep.sh "<코드>"`(받지 않고 찍기만). run.sh에 새 단계면 plan.js names·run.sh mark(notes/08).
3. 끝까지 도는지: `bash tools/dev/smoke.sh <코드>` → `<코드> 0`(수치는 가짜라 의미 없음).
4. `tools/learn/exp_batches.txt`를 새 시험번호만으로 바꿈(비워 두지 않음 — 옛 코드 1~28번이 돎) → main.
5. 사용자에게 "stock_exp.bat을 켜 주세요"만 + 무엇을 시험하는지 불릿 2~3줄·예상 시간.

## 끝난 뒤 검사
- 여섯 곳에 새 코드가 다 있음: `grep -c "<코드>" tools/learn/ad9.js tools/learn/exp.sh tools/learn/exp_order.txt docs/EXP-ORDER.md` → 2·2·1·1 이상.
- 카드를 넣거나 고쳤으면 `node tools/check_page.js` → 오류 없음.
- 결과가 오면 `detail.md` 차례대로 판단 → 표 → 기록(탈락도 "다시 하지 말 것"으로).
