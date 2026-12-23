# stock-experiment 자세히 — PC 결과가 왔을 때

1. PC가 `tools/learn/result/exp_result.txt`를 올림 → fetch·merge 뒤 그 시험 부분만 읽음(`grep -n "묶음 <번호>" tools/learn/result/exp_result.txt`로 줄을 찾아 그 아래만).
2. 판단: 기준 A 대비 전체·앞/뒤 기간·낙폭·절반 되풀이 이긴 비율을 같이 봄. 소수 종목을 빼면 사라지는 이득·들쭉날쭉한 곡선은 채택하지 않음. 평가는 월 100만원 적립 시뮬레이션(건별 평균 수익은 안 씀). 좋은 숫자는 먼저 의심(미래 정보·자료 오류·소수 대박 거래 의존·과적합).
3. 사용자에게 표로: 변형별 연평균·낙폭·기준 대비, 결론(채택/채택 안 함/보류) 한 줄. 채택은 사용자가 정함.
4. 기록
   - `backtest.html`: 카드 한 장 `<div class="bt-x ok|info|same|hold">…<i class="bt-n">번호</i>제목</strong><span>MM-DD · 요약</span><b>결론</b></div>`, 머리 줄 "시험 n번 · 채택 n · 탈락 n" 숫자도 → `node tools/check_page.js`
   - notes/04(규칙 시험)나 notes/10(AD9 묶음) 맨 아래 `- 날짜(KST): 무엇(사용자 "말")` + 탈락이면 "다시 하지 말 것"
   - 채택이면 규칙 코드·notes/13·CLAUDE.md '지금'도 바꾸고 사용자에게 "stock_learn.bat을 켜 주세요"
5. `exp_batches.txt`는 다음 시험 때 바꿈(비워 두지 않음). 클라우드에서 만든 결과는 result/에 올리지 않음.
