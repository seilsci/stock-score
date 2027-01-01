// =====================================================
// 주식 서버
// FILE   : signal.gs
// ROLE   : 월봉 → 신호(매수·유예·매도), 확인 매수 후보, 익절(2배) 상태, 금리 판단, 시트 한 줄
// RULES  : 시트를 건드리지 않는다. 바깥에 묻는 것은 금리(rates_) 하나
//          규칙은 tools/learn/7_backtest.js(confirmTrig·rateJ)·journal.html(마감 직전 다시 계산)과 같아야 한다 → 바꾸면 같이. 채택한 까닭은 notes/13(근거 01·02·05)
//   매수 : 전달 종가 ≤ 전달 10이평, 이번 달 최근 종가 > 이번 달 10이평(10이평 = 최근 10달 월말 종가 평균, 이번 달은 최근 종가)
//   유예 : 이번 달 처음 판매 기준 이평 아래로 내려옴. 판매 기준 이평 = 미국 10이평 · 한국 6이평(2026-11-27)
//   매도 : 내려온 뒤 2달째도 아래. 단 미국 국채 10년 금리가 6달 전 달말보다 올라 있으면 유예 없이 바로
// =====================================================

function maAt_(c, i, len) {   // c[i]까지 len달 평균, 모자라면 null
  if (i < len - 1) return null;
  var t = 0; for (var k = i - len + 1; k <= i; k++) t += c[k];
  return t / len;
}
function closes_(mon) { return mon.map(function (x) { return x.close; }); }
function sellLen_(market) { return market === 'US' ? CFG.MONTHS : 6; }

// 종가 c(마지막 = 이번 달) → {sig 신호, cur·prev 이번 달·전달 종가, ma·pma 그 10이평, xma 판매 기준 이평}(모자라면 null). ym = 마지막 달 'YYYYMM'(금리를 그 달 기준으로)
function signal_(market, c, ym) {
  var i = c.length - 1, X = sellLen_(market), g = { sig: '', cur: c[i], prev: i > 0 ? c[i - 1] : null, ma: maAt_(c, i, CFG.MONTHS), pma: maAt_(c, i - 1, CFG.MONTHS), xma: maAt_(c, i, X) };
  if (g.pma === null) return g;   // 11달이 안 됨
  var x1 = maAt_(c, i - 1, X), x2 = maAt_(c, i - 2, X), low = g.cur < g.xma, first = low && g.prev >= x1, second = low && g.prev < x1 && x2 !== null && c[i - 2] >= x2;
  g.sig = g.prev <= g.pma && g.cur > g.ma ? '매수' : second || (first && rateAt_(0, ym)) ? '매도' : first ? '유예' : g.cur > g.ma ? '위' : '아래';
  return g;
}

// ---------- 매매일 ----------
// 그 달('YYYY-MM')의 한국 마지막 거래일 D 'YYYY-MM-DD'(말일 앞의 마지막 평일, 12월 31일은 한국 장이 쉼). 미국은 D 아침 06:00에 끝난 종가로, 한국은 D 15:20 값으로 정함(2027-01-01 사용자가 확정, notes/13). 화면의 dealDay(tools/pages/local.js)와 같아야 함
function dealDay_(ym) {
  var y = +ym.slice(0, 4), m = +ym.slice(5), d = new Date(Date.UTC(y, m, m === 12 ? -1 : 0)); while (d.getUTCDay() % 6 === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ---------- 확인 매수 후보 ----------
// 돌파 달(전달 종가 ≤ 10이평, 그달 종가 > 10이평)의 다음 달 시가에 샀다고 본 가상 포지션이, 안 팔린 채 이번 달에 처음 '+10% 이상 · 5>10>20이평'이 되면 확인 후보
// 근접 후보 = 지난달까지 안 팔리고 조건도 아직인데 이번 달 값이 +6% 이상(마감 직전 확인 화면용: 지금 값이 월말 종가가 되면 후보가 될 수 있음)
// 돌파가 여럿이면 점수(돌파 달 시점)가 가장 높은 것 하나 → '돌파월|점수', 근접이면 앞에 '~', 없으면 ''
function confirmInfo2_(s, mon) {
  var c = closes_(mon), best = {};
  for (var b = 24; b < c.length - 1; b++) {   // 24 = 점수를 낼 수 있는 첫 달
    if (!(c[b - 1] <= maAt_(c, b - 1, CFG.MONTHS) && c[b] > maAt_(c, b, CFG.MONTHS))) continue;
    var k = confirmAt_(s.market, c, b, mon[b + 1].open, mon[mon.length - 1].ym, function (j) { return s.market === 'US' ? pickedIn_(mon[j].ym, s.code) : null; }), sc = k ? scoreMonthly_(mon.slice(0, b + 1), s) : '';
    if (sc !== '' && (!best[k] || sc > best[k].sc)) best[k] = { ym: mon[b].ym, sc: sc };
  }
  var z = best['확인'] || best['근접']; return z ? (best['확인'] ? '' : '~') + z.ym + '|' + z.sc : '';
}
// 지난달들은 실제 월말 종가로 되짚지만, 미국은 그 전날 종가로 정했으므로 그 달 후보였는지(seen(j) = true·false, 적어 둔 것이 없으면 null)가 있으면 그것을 따름 → 정할 때 모자랐다가 월말에만 넘긴 종목이 다음 달에 빠지지 않음
function confirmAt_(market, c, b, p0, ym, seen) {   // 돌파 달 b, 산 값 p0, 마지막 달 ym → '확인' | '근접' | ''
  if (!(p0 > 0)) return '';
  for (var j = b + 1, last = c.length - 1, tp = false, cnt = 0; j <= last; j++) {
    var p = c[j], ma = maAt_(c, j, CFG.MONTHS), sold = false;
    if (p >= 2 * ma) tp = true; else sold = tp;                                                    // 익절: 10이평 2배에 닿았다가 내려오면 판 것
    if (!sold && p < ma) sold = ++cnt >= (rateAt_(last - j, ym) ? 1 : 2); else if (p >= ma) cnt = 0;   // 이탈: 2달째 아래(금리가 오르던 때는 바로)면 판 것
    var was = j < last ? seen(j) : null, hit = p / p0 - 1 >= 0.1 && maAt_(c, j, 5) > ma && ma > maAt_(c, j, 20);
    if (!sold && (was === null ? hit : was || (hit && p >= 2 * ma))) {
      // 처음 채운 달이 이번 달이어야 함. 이미 10이평 2배 이상이면 뺌(익절이 켜진 채 사는 모순, 묶음 73), 한국은 판매 기준 6이평 아래면 뺌(묶음 74)
      return j === last && p < 2 * ma && !(market !== 'US' && p < maAt_(c, j, sellLen_(market))) ? '확인' : '';
    }
    if (j === last) return p / p0 - 1 >= 0.06 ? '근접' : '';
    if (sold) return '';
  }
}

// ---------- 익절(2배) ----------
// 월 종가가 10이평의 2배 이상이면 '도달|배율|달', 지난달에 2배였다가 이번 달 내려오면 '하락|…'(이번 달 말 매도 신호). 보유 여부와 상관없는 시장 기준
function tpInfo_(mon) {
  var c = closes_(mon), i = c.length - 1, at = function (k) { var ma = maAt_(c, k, CFG.MONTHS); return ma && c[k] >= 2 * ma ? round_(c[k] / ma) + '|' + mon[k].ym : ''; };
  if (i < CFG.MONTHS) return '';
  var now = at(i), was = at(i - 1); return now ? '도달|' + now : was ? '하락|' + was : '';
}

// ---------- 금리 ----------
// 미국 국채 10년 금리(FRED DGS10, 하루 단위) → {now: 이번 달, by: {달 'YYYY-MM': 그달 마지막 값}, ok: 받았는지}. 6시간 기억, 못 받으면 빈 표(= 오르는 중 아님, 이 실행 동안 다시 묻지 않음)
var RATES_ = null;
function rates_() {
  if (RATES_) return RATES_;
  var C = cacheGet_('rates'), by = jsonOf_(C.str) || {}, ym = ym_(); RATES_ = { now: ym, by: by, ok: true }; if (Object.keys(by).length) return RATES_;
  try {
    UrlFetchApp.fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10&cosd=' + ymAdd_(ym, -36) + '-01', { headers: CFG.UA }).getContentText().split('\n').slice(1).forEach(function (l) {
      var p = l.trim().split(','); if (p[1] && p[1] !== '.') by[p[0].slice(0, 7)] = +p[1];   // 날짜순이라 마지막에 남는 것이 그달 마지막 값
    });
  } catch (e) { console.log('금리를 못 받음: ' + e); }
  RATES_.ok = Object.keys(by).length > 0; if (RATES_.ok) cachePut_('rates', JSON.stringify(by), '', C.gen);
  return RATES_;
}
// ym('YYYYMM')을 주면 그 달에서 back달 전: 새 달 첫날 새벽의 갱신은 자료가 아직 지난달 말일 것이라, 이번 달로 세면 한 달 어긋났음(2026-12-30)
function rateAt_(back, ym) { var R = rates_(), m = ymAdd_(ym ? ym.slice(0, 4) + '-' + ym.slice(4) : R.now, -back), a = R.by[m], b = R.by[ymAdd_(m, -6)]; return a !== undefined && b !== undefined && a > b; }   // back달 전에 금리가 오르는 중이었는지(6달 전 달말보다 높음)

// ---------- 시트 한 줄 ----------
// 화면 그래프용 월봉 [[YYYYMM, 시가, 고가, 저가, 종가, 거래량], …]. 점수 계산에 쓴 월봉을 다 보내야 사이트의 '점수 설명'이 시트 점수와 똑같이 나옴
function chart_(mon) { return mon.filter(function (x) { return +x.ym >= CFG.CHART_FROM; }).map(function (x) { return [+x.ym, round_(x.open), round_(x.high), round_(x.low), round_(x.close), Math.round(x.vol || 0)]; }); }
function makeRow_(s, monFull) {   // s = 종목(market.gs 목록), 계산은 최근 CALC_N달만 · 차트는 전부
  var mon = monFull.slice(-CFG.CALC_N), n = mon.length, g = signal_(s.market, closes_(mon), mon[n - 1].ym), cf = confirmInfo2_(s, mon), tp = tpInfo_(mon), show = g.sig === '매수' || g.sig === '매도' || g.sig === '유예' || cf || tp;
  return { '시장': s.market, '코드': s.code, '이름': s.name, '종류': s.type, '시총': s.cap, '시총단위': s.capUnit, '최근종가': round_(g.cur), '10이평': round_(g.ma), '전달종가': round_(g.prev), '전달10이평': round_(g.pma),
    '신호': g.sig, '기준일': mon[n - 1].date, '개월수': n, '차트': show ? JSON.stringify(chart_(monFull)) : '', '점수': g.sig === '매수' ? scoreMonthly_(mon, s) : '', '확인': cf, '익절': tp, '판매이평': round_(g.xma), '배당률': '' };
}
