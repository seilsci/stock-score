// =====================================================
// 주식 서버
// FILE   : config.gs
// ROLE   : 종목 범위·계산 길이, 시트 탭의 칸 이름, 제외할 종목 이름(미국 ETF 목록은 us_etf.gs)
// RULES  : 값만 둔다. 종목 수·제외 규칙은 tools/learn/1_lists.js와 같아야 한다(시험 tools/test/cases/stock.js가 견줌)
// =====================================================

var BUILD_ = 'dev';   // 판 번호: 배포(tools/deploy/gas.js)가 코드 내용으로 만든 번호로 바꿔 넣음 → 코드가 바뀌면 저장본을 저절로 버림

var CFG = {
  KOSPI_N: 330, KOSDAQ_N: 220, US_N: 550,   // 종목 수(오늘 시총 순 = 구매 시점의 시총 기준)
  MONTHS: 10,            // 이동평균 달 수(매수 돌파·익절 2배 기준). 판매 기준 이평은 signal.gs sellLen_
  CALC_N: 47,            // 신호·점수 계산에 쓰는 최근 달 수
  CHART_FROM: 200301,    // 화면 그래프에 보내는 월봉 시작(2003-01부터 전부)
  CHART_P1: 1041379200,  // 위 시작의 UNIX 초(야후 period1)
  NAVER_N: 312,          // 네이버 한국 월봉 요청 개수(2003-01부터 충분히)
  BATCH: 40,             // 한꺼번에 동시에 받는 수(100으로 올렸더니 야후 31.6→37.0초, 네이버 31.8→47.5초로 오히려 느려 되돌림)
  UA: { 'User-Agent': 'Mozilla/5.0' }
};

// 한국·미국 탭의 칸(A~S). 코드 안에서 종목 한 줄은 이 이름을 단 객체이고 시트에 쓸 때만 배열이 됨 → 몇 번째 칸인지 세지 않음. 사이트 답도 이 이름 그대로
// 차트 = 월봉 JSON 글자, 확인 = '돌파월|점수'(근접 후보는 앞에 ~), 익절 = '도달|배율|달' 또는 '하락|배율|달', 배당률(%)은 없으면 0·아직 못 받았으면 빈칸
var HEAD = ['시장', '코드', '이름', '종류', '시총', '시총단위', '최근종가', '10이평', '전달종가', '전달10이평', '신호', '기준일', '개월수', '차트', '점수', '확인', '익절', '판매이평', '배당률'];
var HEAD_FMT_ = { 2: '@', 3: '@', 4: '@', 6: '@', 11: '@', 12: '@', 14: '@', 16: '@', 17: '@' };   // 글자 칸: 코드 005930·기준일이 숫자·날짜로 바뀌지 않게
var STAMP_COL_ = 21;     // 갱신 시각: 첫 줄 U '갱신' · V 'yyyy-MM-dd HH:mm'
var SNAP_ = { kr: ["'한국'!A1:V", 1, 22], us: ["'미국'!A1:V", 1, 22], my: ["'내일지'!A1:B", 1, 2] };

// 제외 종목: 채권·금리(CD·KOFR)·머니마켓·단기채처럼 가격이 거의 안 움직이는 것, 레버리지·인버스(음의 복리)
var EXCLUDE_RE = /채권|국채|국고채|회사채|특수은행채|금융채|국공채|통안채|크레딧|하이일드|단기자금|금리|머니마켓|레버리지|인버스|곱버스|\b[23]X\b|1\.5X/;
// 미국: 채권·지방채·우선주 중심의 폐쇄형 펀드
var EXCLUDE_US_RE = /Muni|Municipal|Bond Trust|(Fund|Fd|Closed).*(High Yield|High Income|Floating Rate|Credit|Loan|Treasury|Mortgage|Duration|Preferred|Income Solutions|Dynamic Income|Corporate & Income|Multi-Sector|Core Bond)|(High Yield|High Income|Floating Rate|Credit|Loan|Treasury|Preferred|Income Solutions|Dynamic Income|Corporate & Income|Multi-Sector|Core Bond).*(Fund|Fd|Closed)/i;
