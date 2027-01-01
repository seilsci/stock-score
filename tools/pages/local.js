// 주식 세 쪽 가운데 두 곳 이상이 같이 쓰는 화면 코드(2026-12-22, 목록 index.html과 매매일지 journal.html에 똑같이 두 벌 있던 것 — 한쪽만 고치면 같은 종목 점수가 쪽마다 달라짐).
// 쓰는 법: 페이지 맨 앞 @common 줄에 구역 이름을 적고 `python3 tools/pages/page_ver.py index.html journal.html backtest.html`이 넣음(page_ver.py 머리 ①). 줄 전체가 주석인 줄은 빼고 넣음.
// 여러 저장소가 같이 쓰는 것은 common.js(원본 household-ledger)로.

//@score 점수 풀이: 지표 → 예측값 → 0~100 점수와 항목별 몫. 페이지의 전역 W(선형 모델 weights.json)·G(트리 모델 gbm.json, 채택 전이면 null)를 읽음
function avg_(a) { var t = 0; a.forEach(function (x) { t += x; }); return t / a.length; }
// 지표 계산: 시트(apps-script/score.gs feats_)·학습(tools/learn/3_build.js)과 같은 식(같은지 `node tools/test/score_same.js`). d = 월봉 차트 [[ym, 시, 고, 저, 종, 거래량]...], r = 시트 행(시장·종류만 읽음)
function featsOf(d, r) {
  var mon = d.map(function (x) { var e = function (v) { return v === '' || v == null ? null : +v; };
    return { open: e(x[1]), high: e(x[2]), low: e(x[3]), close: +x[4], vol: +x[5] || 0 }; });
  var n = mon.length; if (n < 25) return null;
  var c = mon.map(function (x) { return x.close; });
  var ma = c.map(function (x, i) { return i >= 9 ? avg_(c.slice(i - 9, i + 1)) : null; });
  var above = c.map(function (x, i) { return ma[i] == null ? null : x > ma[i]; });
  var i = n - 1, v = mon.map(function (x) { return x.vol || 0; });
  var vAvg = avg_(v.slice(i - 12, i)) || 1;
  var v3 = avg_(v.slice(i - 2, i + 1)), v12 = avg_(v.slice(i - 14, i - 2)) || 1;
  var hi24 = Math.max.apply(null, mon.slice(i - 24, i).map(function (x) { return x.high; }));
  var hi36 = Math.max.apply(null, mon.slice(Math.max(0, i - 36), i).map(function (x) { return x.high; }));
  var lr = []; for (var k = i - 11; k <= i; k++) lr.push(Math.log(c[k] / c[k - 1]));
  var mm = avg_(lr), volat = Math.sqrt(lr.reduce(function (t, x) { return t + (x - mm) * (x - mm); }, 0) / 12);
  var ma12 = avg_(c.slice(i - 11, i + 1)), ma24 = avg_(c.slice(i - 23, i + 1));
  var ma60 = n >= 60 ? avg_(c.slice(i - 59, i + 1)) : ma12;
  var last = mon[i];
  var cross = 0, ab = 0, below = 0;
  for (var k = i - 24; k < i; k++) { if (above[k] !== above[k - 1]) cross++; if (above[k]) ab++; }
  for (var k = i - 1; k >= 0 && above[k] === false; k--) below++;
  var hl = (last.high - last.low) || 1, up = 0, mu = 0;
  for (var k = i - 5; k <= i; k++) { if (c[k] > c[k - 1]) up++; if (ma[k] > ma[k - 1]) mu++; }
  var pf = 0;
  for (var k = Math.max(11, i - 36); k < i - 1; k++)
    if (c[k - 1] <= ma[k - 1] && c[k] > ma[k]) { for (var j = k + 1; j <= Math.min(k + 3, i - 1); j++) if (!above[j]) { pf++; break; } }
  return {
    gap: c[i] / ma[i] - 1, slope1: ma[i] / ma[i - 1] - 1, slope3: ma[i] / ma[i - 3] - 1,
    cross24: cross, below: below, above24: ab / 24, c_ma12: c[i] / ma12 - 1, ma10_ma24: ma[i] / ma24 - 1,
    vol: Math.log((last.vol + 1) / (vAvg + 1)), vol3: Math.log((v3 + 1) / (v12 + 1)),
    body: (c[i] - last.open) / last.open, upwick: (last.high - Math.max(last.open, c[i])) / hl,
    lowwick: (Math.min(last.open, c[i]) - last.low) / hl, range: hl / last.open,
    ret1: c[i] / c[i - 1] - 1, ret3: c[i] / c[i - 3] - 1, ret12: c[i] / c[i - 12] - 1,
    high24: c[i] / hi24 - 1, dd36: c[i] / hi36 - 1, volat12: volat,
    idx_above: 0, idx_slope: 0, idx_ret12: 0,
    us: r['시장'] === 'US' ? 1 : 0, etf: r['종류'] === 'stock' ? 0 : 1,
    turn: Math.log10(avg_(v.slice(i - 12, i)) * c[i] + 1), up6: up, slope6: ma[i] / ma[i - 6] - 1,
    c_ma60: c[i] / ma60 - 1, hi12_break: c[i] >= Math.max.apply(null, mon.slice(i - 12, i).map(function (x) { return x.high; })) ? 1 : 0,
    vol_max36: last.vol / (Math.max.apply(null, v.slice(Math.max(0, i - 36), i)) || 1),
    prev_fail: pf, ma_up6: mu, close_pos: (c[i] - last.low) / hl, gap_prev: c[i - 1] / ma[i - 1] - 1
  };
}
// 트리 점수 모델(gbm.json): 있으면 이것으로, 없으면 선형 모델(weights.json)로
function gbmX(fv) { return G.feats.map(function (p) { var v = fv[p.f]; if (v == null || isNaN(v)) return p.m; return Math.min(p.hi, Math.max(p.lo, v)); }); }
// 점수 모델의 나무들을 따라가 더한 값
function gbmEval(x) {
  var s = G.init;
  for (var i = 0; i < G.trees.length; i++) { var T = G.trees[i], nd = 0; while (T.f[nd] >= 0) nd = x[T.f[nd]] <= T.t[nd] ? T.l[nd] : T.r[nd]; s += T.v[nd]; }
  return s;
}
// 0~n-1의 차례를 섞어 times번 fn(차례). 난수 씨앗이 늘 같아 같은 종목이면 항목별 몫도 늘 같음
function shuffled(n, times, fn) {
  var idx = [], seed = 12345, i, k, tmp, rnd = function () { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  for (i = 0; i < n; i++) idx.push(i);
  for (var t = 0; t < times; t++) {
    for (i = n - 1; i > 0; i--) { k = Math.floor(rnd() * (i + 1)); tmp = idx[i]; idx[i] = idx[k]; idx[k] = tmp; }
    fn(idx);
  }
}
// 항목별 몫(샤플리): 기준 종목(지표 중앙값)에서 시작해 항목을 하나씩 실제 값으로 바꿀 때 점수가 오른 만큼을, 바꾸는 순서를 섞어 평균. 합 = 최종 − 기준
function gbmShapley(x0) {
  var ref = G.feats.map(function (p) { return p.med != null ? p.med : p.m; }), P = 300, zero = function () { return 0; }, phiS = ref.map(zero), phiR = ref.map(zero);
  shuffled(ref.length, P, function (idx) {
    var cur = ref.slice(), r = G.base, sc = rawToScore(r);
    idx.forEach(function (j) {
      if (x0[j] === cur[j]) return;
      cur[j] = x0[j]; var r2 = gbmEval(cur), sc2 = rawToScore(r2);
      phiR[j] += r2 - r; phiS[j] += sc2 - sc; r = r2; sc = sc2;
    });
  });
  return { pts: phiS.map(function (v) { return v / P; }), raw: phiR.map(function (v) { return v / P; }) };
}
// 종목 하나의 점수와 항목별 몫. light면 점수만
function gbmExplain(fv, light) {
  var x = gbmX(fv), raw = gbmEval(x), out = { raw: raw, score: Math.round(rawToScore(raw)), base: rawToScore(G.base), b: G.base, items: [] };
  if (light) return out;
  var sh = gbmShapley(x);
  G.feats.forEach(function (p, i) { out.items.push({ f: p.f, v: fv[p.f] == null || isNaN(fv[p.f]) ? p.m : fv[p.f], contrib: sh.raw[i], pts: sh.pts[i] }); });
  return out;
}
// 예측값 → 점수(0~100): 시트와 같은 표(pct)로 바꿈
function rawToScore(raw) {
  var pct = G ? G.pct : W.pct, lo = 0, hi = pct.length - 1;
  while (lo < hi) { var mid = (lo + hi) >> 1; if (pct[mid] < raw) lo = mid + 1; else hi = mid; }
  return lo / (pct.length - 1) * 100;
}
// 항목별 "점수 몫": 기준값에서 시작해 항목을 하나씩 더할 때 점수가 오른 만큼을, 더하는 순서를 1500번 섞어 평균냄(샤플리 값).
// 어떤 순서로 더해도 합은 (최종 점수 - 기준 점수)가 되고, 순서에 따른 유불리가 없음
function shapleyPoints(contribs, b) {
  var P = 1500, phi = contribs.map(function () { return 0; }), base = rawToScore(b);
  shuffled(contribs.length, P, function (idx) {
    var r = b, prev = base;
    idx.forEach(function (j) { r += contribs[j]; var cur = rawToScore(r); phi[j] += cur - prev; prev = cur; });
  });
  return phi.map(function (x) { return x / P; });
}
// 지표 값 모음 fv → { raw 예측값, score 점수, base 기준 점수, b 기준값, items [{f 지표, v 값, contrib 가감, pts 점수 몫}] }. light = 점수만 필요할 때(몫은 안 셈)
function explainFv(fv, light) {
  if (G) return gbmExplain(fv, light);
  var raw = W.b, items = [];
  W.feats.forEach(function (w) {
    var v = fv[w.f]; if (v == null || isNaN(v)) v = w.m;
    var c = (Math.min(w.hi, Math.max(w.lo, v)) - w.m) / w.sd * w.w;
    raw += c; items.push({ f: w.f, v: v, contrib: c });
  });
  if (!light) { var pts = shapleyPoints(items.map(function (x) { return x.contrib; }), W.b); items.forEach(function (x, i) { x.pts = pts[i]; }); }
  return { raw: raw, score: Math.round(rawToScore(raw)), base: rawToScore(W.b), b: W.b, items: items };
}
// 항목 이름·풀이·묶음. 달을 가리키는 말만 쪽마다 다름(목록은 '이번 달', 매매일지는 '그달') → 목록 쪽이 자기 말로 바꿔 씀
var GROUPS = [
  ['추세·이평선', ['gap', 'gap_prev', 'slope1', 'slope3', 'slope6', 'ma10_ma24', 'c_ma12', 'c_ma60', 'ma_up6', 'above24', 'cross24', 'below', 'prev_fail']],
  ['가격 모멘텀·위치', ['ret1', 'ret3', 'ret12', 'up6', 'high24', 'dd36', 'hi12_break']],
  ['매수 달 캔들 모양', ['body', 'upwick', 'lowwick', 'range', 'close_pos']],
  ['거래량·거래대금', ['vol', 'vol3', 'vol_max36', 'turn']],
  ['변동성', ['volat12']],
  ['시장·종목 구분', ['us', 'etf', 'idx_above', 'idx_slope', 'idx_ret12']]
];
var FD = {
  gap: '종가가 10이평보다 얼마나 위인지', gap_prev: '전달 종가가 전달 10이평 대비 어디였는지', slope1: '10이평의 1개월 기울기', slope3: '10이평의 3개월 기울기',
  slope6: '10이평의 6개월 기울기', ma10_ma24: '10이평 ÷ 24이평', c_ma12: '종가 ÷ 12이평', c_ma60: '종가 ÷ 60이평(데이터 짧으면 12이평)',
  ma_up6: '최근 6개월 중 10이평이 오른 달', above24: '최근 24개월 중 종가가 10이평 위였던 비율', cross24: '최근 24개월 이평 교차 횟수',
  below: '직전까지 10이평 아래였던 연속 개월', prev_fail: '최근 3년 돌파 후 3개월 안에 깨진 횟수',
  ret1: '최근 1개월 수익률', ret3: '최근 3개월 수익률', ret12: '최근 12개월 수익률', up6: '최근 6개월 중 오른 달',
  high24: '24개월 고점 대비', dd36: '36개월 최고점 대비 낙폭', hi12_break: '12개월 신고가 돌파 여부',
  body: '캔들 몸통(시가→종가)', upwick: '윗꼬리 비율', lowwick: '아랫꼬리 비율', range: '고가-저가 변동폭', close_pos: '고저 범위 중 종가 위치',
  vol: '그달 거래량 ÷ 최근 12개월 평균', vol3: '최근 3개월 ÷ 그 전 거래량', vol_max36: '그달 거래량 ÷ 36개월 최대', turn: '월 거래대금 크기',
  volat12: '최근 12개월 월간 변동성', us: '미국 종목 여부', etf: 'ETF·ETN 여부',
  idx_above: '시장 지수가 10이평 위인지', idx_slope: '시장 지수 이평 기울기', idx_ret12: '시장 지수 12개월 수익'
};
var FN = {
  gap: '이평 대비 위치', gap_prev: '전달 이평 대비', slope1: '이평 기울기(1개월)', slope3: '이평 기울기(3개월)', slope6: '이평 기울기(6개월)',
  ma10_ma24: '10이평/24이평', c_ma12: '12이평 대비 종가', c_ma60: '60이평 대비 종가', ma_up6: '이평 상승 개월', above24: '이평 위 비율(24개월)',
  cross24: '이평 교차 횟수', below: '이평 아래 연속', prev_fail: '돌파 실패 횟수', ret1: '1개월 수익률', ret3: '3개월 수익률', ret12: '12개월 수익률',
  up6: '6개월 중 상승 달', high24: '24개월 고점 대비', dd36: '36개월 최고점 낙폭', hi12_break: '12개월 신고가', body: '캔들 몸통', upwick: '윗꼬리',
  lowwick: '아랫꼬리', range: '변동폭', close_pos: '종가 위치', vol: '거래량 변화', vol3: '단기 거래량', vol_max36: '최대 거래량 대비',
  turn: '거래대금 크기', volat12: '12개월 변동성', us: '미국 종목', etf: 'ETF 여부', idx_above: '지수 이평 위', idx_slope: '지수 기울기', idx_ret12: '지수 12개월 수익'
};
// 지표 값을 읽을 수 있는 글로
function fmtF(f, v) {
  if (f === 'us' || f === 'etf' || f === 'hi12_break' || f === 'idx_above') return v ? '예' : '아니오';
  if (f === 'cross24' || f === 'prev_fail') return v + '회';
  if (f === 'below' || f === 'up6' || f === 'ma_up6') return v + '개월';
  if (f === 'above24' || f === 'upwick' || f === 'lowwick' || f === 'close_pos' || f === 'vol_max36') return (v * 100).toFixed(0) + '%';
  if (f === 'vol' || f === 'vol3') return '×' + Math.exp(v).toFixed(2);
  if (f === 'turn') return '10^' + v.toFixed(1);
  return (v > 0 ? '+' : '') + (v * 100).toFixed(1) + '%';
}
function sgn(x) { return (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toFixed(1); }
function sp(x) { return (x > 0.05 ? '+' : x < -0.05 ? '−' : '') + Math.abs(x).toFixed(1) + '점'; }

// 점수 나무 HTML(안내 두 줄 + 최종 점수 + 묶음별 가지). e = explainFv 결과, note(x) = 항목 값 글(없으면 fmtF)
function scoreTree(e, note) {
  var byF = {}; e.items.forEach(function (x) { byF[x.f] = x; });
  var gs = GROUPS.map(function (g) {
    var its = g[1].map(function (k) { return byF[k]; }).filter(Boolean).sort(function (a, b) { return Math.abs(b.pts) - Math.abs(a.pts); });
    return { n: g[0], items: its, sum: its.reduce(function (t, x) { return t + x.pts; }, 0) };
  }).sort(function (a, b) { return Math.abs(b.sum) - Math.abs(a.sum); });
  var maxG = Math.max.apply(null, gs.map(function (g) { return Math.abs(g.sum); })) || 1;
  var maxF = Math.max.apply(null, e.items.map(function (x) { return Math.abs(x.pts); })) || 1;
  var bar = function (x, m) { var w = Math.min(50, Math.abs(x) / m * 50); return '<div class="tr-bar"><i class="' + (x >= 0 ? 'pos' : 'neg') + '" style="width:' + w + '%"></i></div>'; };
  var total = e.score - Math.round(e.base);
  var h = '<div class="sc-sub" style="color:var(--fg);background:var(--chip);border-radius:8px;padding:8px 10px"><b>참고용입니다.</b> 점수는 돌파한 달 시점의 "예상 수익의 순위"이며 올라갈 확률이 아닙니다. 최근 확인(같은 후보에서 순위만 무작위로 600번 섞어 비교)에서는 점수가 수익을 더 올려 주지는 못했고(연평균은 무작위와 구분 안 됨), 대신 큰 손실과 낙폭을 줄이는 일을 했어요(최대 낙폭 −20% 대 무작위 중앙 −28%). 성적은 소수의 대박 거래에 크게 기대고, 상장폐지 종목이 빠진 자료(영향은 연 1%p 안팎)라 앞으로를 보장하지 않습니다.</div><div class="sc-sub">평범한 신호의 점수(기준)에서 시작해, 항목마다 점수를 올리고 내려서 최종 점수가 됩니다. 아래 숫자가 <b>그 항목이 점수를 몇 점 올리거나 내렸는지</b>예요. 항목을 눌러 펼쳐 보세요.</div>'
    + '<div class="tr-root"><span class="big">' + e.score + '점</span><span>= 기본점수 ' + Math.round(e.base) + '점 ' + (total >= 0 ? '+ ' : '− ') + Math.abs(total) + '점<br><span class="meta">학습 때 신호 중 상위 ' + Math.max(1, 100 - e.score) + '%</span></span></div>'
    + '<div class="tr-kids">'
    + '<div class="tr-node"><div class="tr-base"><span><b>기본점수</b> <span class="meta">(평균적인 매수 신호, 예측 수익 ' + sgn(e.b) + '%)</span></span><b>' + Math.round(e.base) + '점</b></div></div>';
  gs.forEach(function (g, gi) {
    h += '<div class="tr-node"><details class="tr-g"' + (gi < 2 ? ' open' : '') + '><summary><span class="nm2">' + g.n + '</span>' + bar(g.sum, maxG)
      + '<span class="tr-v ' + (g.sum >= 0 ? 'p' : 'n') + '">' + sp(g.sum) + '</span></summary><div class="tr-kids">';
    g.items.forEach(function (x) {
      h += '<div class="tr-node"><div class="tr-f"><div><div class="fn">' + FN[x.f] + ' <span class="meta">' + (note ? note(x) : fmtF(x.f, x.v)) + '</span></div><div class="fd">' + FD[x.f] + '</div></div>'
        + bar(x.pts, maxF) + '<span class="tr-v ' + (x.pts >= 0 ? 'p' : 'n') + '">' + sp(x.pts) + '</span></div></div>';
    });
    h += '</div></details></div>';
  });
  return h + '</div>';
}

//@cut 큰 자료 글자 {이름: 배열, …}를 통째로 풀지 않고 이름마다 잘라만 둠 → cutGet으로 쓸 때 그 종목만 풂(여는 동안 쓰는 것은 몇 종목뿐)
// i = 첫 이름의 따옴표 자리, end = 배열이 끝나는 글자(']' 또는 배열 안 배열이면 ']]'). 꼴이 다르거나 끝이 잘렸으면 null → 부르는 쪽이 통째로 풀어 오류를 가림
function cutMap(t, i, end) {
  var o = {}, a, z, k, n;
  while (t.charAt(i) === '"') {
    a = t.indexOf('":[', i); if (a < 0) return null;
    n = t.charAt(a + 3) === ']' ? 1 : end.length; z = n === 1 ? t.indexOf(']', a) : t.indexOf(end, a); k = t.slice(i + 1, a); if (z < 0 || /["\\]/.test(k)) return null;
    i = z + n; o[k] = t.slice(a + 2, i); if (t.charAt(i) !== ',') break; i++;
  }
  return t.charAt(i) === '}' ? o : null;
}
function cutGet(o, k) { var v = o[k]; if (typeof v === 'string') { try { v = JSON.parse(v); } catch (e) { v = null; } o[k] = v; } return v || null; }

//@txt 글자: 화면에 넣을 때 태그 막기 · 달러 · 거래대금 줄여 쓰기(한국 조·억·만원, 미국 B·M·K)
// 달러: 소수 둘째 자리까지 = toLocaleString('en-US', {소수 2자리})와 같은 글자(120만 값으로 견줌). 그것은 부를 때마다 숫자 틀을 새로 만들어 느림. 'e2'로 자리를 옮겨 반올림해야 1.005 같은 값도 같음
function usd2(v) { var a = Math.abs(v), r = Math.round(+(a + 'e2')) / 100; return (v < 0 ? '-' : '') + (r === r ? r : a).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ','); }
function esc(s) { return pgEsc(s); }
// 주가 하나(원화는 원 단위로)
function pxS(v, us) { return us ? '$' + usd2(+v) : pgNum(Math.round(v)) + '원'; }
// 큰 돈을 짧게(한국은 조·억, 미국은 B·M·K)
function bigNum(v, us) {
  if (!(v > 0)) return '-';
  if (us) return '$' + (v >= 1e9 ? (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : Math.round(v));
  if (v >= 1e12) return (v / 1e12).toFixed(2) + '조원';
  if (v >= 1e8) return pgNum(Math.round(v / 1e8)) + '억원';
  return pgNum(Math.round(v / 1e4)) + '만원';
}

//@keep 이 기기에 기억하기(localStorage). 저장이 막힌 브라우저면 읽을 때는 없는 것(null)으로, 쓸 때는 그냥 넘어감
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
// o = {이름: 값, …}, 값이 null이면 지움. 저장 공간이 모자라면 거기서 멈추고 false
function lsPut(o) { try { for (var k in o) { if (o[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, o[k]); } return true; } catch (e) { return false; } }
// '내 일지'를 보는 중인가: 주소에 ?x=1이 있을 때만. 기억하지 않음(전에는 한 번 열면 일반 화면에서 눌러도 내 일지로 넘어갔음, 2026-12-31 사용자 "직링크 아니면 안넘어가게 해줘")
function myMode() { return /[?&]x=1(&|$)/.test(location.search); }

//@font 글꼴이 갈아 끼워지며 글자 자리가 흔들리지 않게(2026-12-30 사용자 "지금도 새로고침하면 자료가 흔들렸다가 제자리로와"): 기기 글꼴로 먼저 그렸다가 웹 글꼴이 읽히면 이름·점수 자리가 몇 픽셀씩 밀렸음.
// 글꼴 표(css)를 이 기기에 두고 → 다음부터는 머리에서 바로 넣고(fontUse) → 글꼴까지 갖춘 뒤에 보임(fontShow). 처음 온 기기는 전처럼 먼저 보이고 나중에 바뀜. 가리는 모양은 theme.css의 .x-open
var FONT_ON=false;                           // 받아 둔 글꼴 표로 그리는 중
var FONT_LATE=false;                         // 3초가 지나 먼저 보였나(그 뒤에는 자리를 다시 맞추지 않음)
var FONT_HOLD=null, FONT_END=null;           // 그리기를 막아 두는 것 둘: 글꼴 css(fontHold) · 쪽 끝까지 읽기(#page-end)
function fontOpen(late){                     // 가린 것과 글꼴 막음을 풀어 보임. late = 3초가 지나도 못 보인 때(setTimeout에서): js 파일 하나가 늦으면 쪽 끝을 못 읽어 #page-end가 안 풀리므로 그것도 치움(2026-12-30 Duet: 6초 늦으면 화면도 6초 늦었음)
  // 보통 때는 #page-end를 그냥 둠: 미리 치우면 브라우저가 보던 자리로 되돌리기 전에 한 번 칠해 다른 자리가 비침(2026-12-30 Duet, 종목 미국 탭)
  document.documentElement.classList.remove('x-open'); if(FONT_HOLD) FONT_HOLD.remove(); if(late===true){ FONT_LATE=true; if(FONT_END) FONT_END.remove(); }
}
function fontHold(U){                        // 지난번에 쓴 글꼴 파일(U = 주소들)이 다 올 때까지 그리기를 막음 → 그동안 새로고침 전 화면이 그대로 남음. 내용을 숨기고 기다리면(visibility·display) 숨긴 만큼 빈 화면이 나옴(2026-12-30 사용자 "빈 화면 갔다가 그려짐")
  // 브라우저가 기다려 주는 것은 '다 못 받은 css'뿐이라, 그 파일들을 부르는 css를 둠(글꼴은 css가 아니라 버려지고, 받는 것은 위 fontPre와 같은 파일이라 한 번). 글꼴 쪽이 먼저 끝나게 작은 css 몇 개를 거쳐 조금 늦게 부름
  if(!U.length) return;
  try{ for(var n=12,u='';n--;) u=URL.createObjectURL(new Blob([u?'@import url('+u+');':U.map(function(x){ return '@import url("'+x+'");'; }).join('')],{type:'text/css'}));
    var l=FONT_HOLD=document.createElement('link'); l.rel='stylesheet'; l.setAttribute('blocking','render'); l.href=u; document.head.appendChild(l); }catch(e){}
}
function fontUse(){                          // 머리에서 부름
  var c=lsGet('gfcss'), s, h=document.documentElement; if(!c||!document.fonts) return; s=document.createElement('style'); s.textContent=c; document.head.appendChild(s); FONT_ON=true; fontHold(fontPre(s.sheet.cssRules));
  // 다 읽을 때까지 한 번도 칠하지 않게(쪽 끝의 #page-end까지): 브라우저는 새 쪽을 처음 칠할 때까지 옛 화면을 두므로, 새로고침이 깜박이지 않고 바로 바뀜(2026-12-30 사용자 "새로고침하면 깜박하고 다시 화면이 돌아옴"). 모르는 브라우저는 그냥 넘어감
  var l=FONT_END=document.createElement('link'); l.rel='expect'; l.href='#page-end'; l.setAttribute('blocking','render'); document.head.appendChild(l);
  h.classList.add('x-open'); setTimeout(fontOpen,3000,true);      // 화면 코드가 고장 나거나 파일이 늦어도 3초 뒤엔 보임
}
function fontCss(l){                         // 글꼴 표를 받음(link의 onload): 처음이면 바로 쓰고, 다음을 위해 적어 둠
  l.onload=null; if(!FONT_ON) l.rel='stylesheet';
  fetch(l.href).then(function(r){ return r.ok?r.text():''; }).then(function(t){ if(/@font-face/.test(t)&&t!==lsGet('gfcss')) lsPut({gfcss:t}); }).catch(function(){});
}
function fontKey(f){ return f.family+f.weight+f.unicodeRange; }
function fontList(){ var L=[]; document.fonts.forEach(function(f){ L.push(f); }); return L; }
function fontPre(R){                         // 지난번에 쓴 글꼴 조각(한글은 백여 조각으로 나뉘어 있음)을 쪽을 읽는 동안 미리 부름 → 다 읽었을 때 바로 보일 수 있게. 그 파일 주소들을 돌려줌(R = 글꼴 표의 규칙, 조각과 같은 차례)
  var U, out=[]; try{ U=JSON.parse(lsGet('gfuse')); }catch(e){} if(!U) return out;
  fontList().forEach(function(f,i){ if(U.indexOf(fontKey(f))<0) return; f.load().catch(function(){}); var m=R[i]&&/url\("?([^")]+)/.exec(R[i].style.getPropertyValue('src')); if(m) out.push(m[1]); });
  return out;
}
function fontKeep(){                         // 떠날 때 쓴 조각을 적어 둠. 아직 받는 중인 것도(빼면 다음에 안 기다려 빈 화면이 나왔음, 2026-12-30 Duet) — 떠나는 순간 받던 것은 'error'로 바뀌어 있어 부른 적이 있는 것은 모두
  if(FONT_ON) lsPut({gfuse:JSON.stringify(fontList().filter(function(f){ return f.status!=='unloaded'; }).map(fontKey))});
}
function fontShow(first){                    // 다 그린 뒤 부름: 드는 글꼴이 다 읽혔으면 바로, 아니면 읽힐 때(길어야 1.2초) first(자리 맞추기)를 하고 보임
  var done=false, show=function(){ if(done) return; done=true; if(first) first(); var d=document.getElementById('my-dock'); if(d) d.parentNode.insertBefore(d,d.nextSibling);      // 숨겨 둔 큰 창은 보이는 순간 아래가 덜 칠해져 잘려 보였음(2026-12-30 사용자) → 새로 올리면 다 칠한 뒤 보임
    fontOpen(); };
  if(!FONT_ON){ show(); return; }
  document.addEventListener('visibilitychange',function(){ if(document.visibilityState==='hidden') fontKeep(); });
  var wait=function(){ document.body.offsetHeight; var L=fontList().filter(function(f){ return f.status==='loading'; });      // 자리를 한 번 잡아 봐야 어느 조각이 드는지 앎
    if(!L.length) show(); else Promise.all(L.map(function(f){ return f.loaded.catch(function(){}); })).then(function(){ if(!done) wait(); }); };
  wait(); setTimeout(show,1200);
}

//@seat 보던 자리 적고 읽기(이 탭에만): 브라우저에 맡기면 새로고침 때 짐작이 틀려 다른 자리가 먼저 비쳤음(2026-12-30 Duet, 종목 미국 탭). 쓰는 쪽은 history.scrollRestoration='manual' + 떠날 때 seatPut, 열 때 seatGet. name = 적는 이름, k = 어느 탭인가
function seatTop(q){ var e=document.querySelector(q); return e?Math.round(e.getBoundingClientRect().top+window.scrollY):null; }
function seatNow(k,marks){                   // 지금 자리 {k, y, end 맨 아래인가, m 가장 가까운 칸과 거기서 떨어진 만큼, t 적은 때}. marks(칸 고르개들)를 주면 위쪽 글이 늘거나 줄어도 그 칸을 기준으로 되돌림(안 주면 y 그대로)
  var y=Math.round(window.scrollY), m=null; (marks||[]).forEach(function(q){ var d=seatTop(q); if(d!==null&&(!m||Math.abs(d-y)<Math.abs(m[1]))) m=[q,d-y]; });
  return {k:k,y:y,end:y>0&&y>=document.documentElement.scrollHeight-window.innerHeight-4,m:y>0?m:null,t:Date.now()};      // 맨 아래면 그렇게 적어, 길이가 달라져도 맨 아래로
}
function seatStore(name,s){ try{ sessionStorage.setItem(name,JSON.stringify(s)); }catch(e){} }
function seatPut(name,k){ seatStore(name,seatNow(k)); }
function seatRead(name){ try{ return JSON.parse(sessionStorage.getItem(name)); }catch(e){ return null; } }      // 없거나 막혔거나 깨졌으면 null
function seatGet(name,k){                    // 새로고침이나 뒤로 가기로 열었고 같은 탭이면 적어 둔 자리, 아니면 null(링크로 새로 열면 처음 자리)
  var s=seatRead(name), n=performance.getEntriesByType('navigation')[0]; return !s||n&&n.type==='navigate'||s.k!==k?null:s;
}
function seatGo(s){ var d=s.m&&seatTop(s.m[0]); window.scrollTo(0,s.end?document.documentElement.scrollHeight:d!=null?d-s.m[1]:s.y); }

//@stat 장부에서 계산한 숫자(tools/learn/11_site.js → result/site_stats.json)로 화면의 [data-st] 글자를 바꿈. 파일이 없거나 깨졌으면 HTML에 적힌 값 그대로
function siteStats(then) {     // then(S) = 글자 말고 더 바꿀 것
  fetch('tools/learn/result/site_stats.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (S) {
    if (!S) return;
    document.querySelectorAll('[data-st]').forEach(function (e) { var v = S.text && S.text[e.getAttribute('data-st')]; if (v != null && v !== '') e.textContent = v; });
    if (then) then(S);
  }).catch(function () {});
}

//@css 색 읽기: theme.css의 색 이름(--fg 등) → 지금 밝기 모드의 값(그래프를 그릴 때)
function cssv(n) { return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }

//@bar 월봉과 그 그래프(목록·매매일지): 봉 다듬기 · 이평 · 붓질 · 값 상자. 무엇을 어떻게 그리는지는 쪽마다 다름(notes/09). 색은 css, 글자는 txt 구역
// 시트가 준 봉 한 줄 [연월, 시, 고, 저, 종, 거래량] → 숫자로. 빈 시가·고가·저가는 종가로 메움
function barRow(x) { var c = +x[4], o = +x[1] || c; return [+x[0], o, Math.max(+x[2] || 0, o, c), Math.min(+x[3] || Infinity, o, c), c, +x[5] || 0]; }
// i번째 달까지 n달 평균(이평). 달이 모자라면 null
function maAt(cs, i, n) { if (i < n - 1) return null; var t = 0; for (var k = i - n + 1; k <= i; k++) t += cs[k]; return t / n; }
// 그래프 판 준비: 화면 배율에 맞춰 크기를 잡고 지움 → {g: 붓, W2: 폭, H: 높이}
function cvReady(cv, H) {
  var W2 = cv.clientWidth || 600, dpr = window.devicePixelRatio || 1, g = cv.getContext('2d', { willReadFrequently: true });      // 그래픽 장치 대신 바로 칠함: 글과 같은 순간에 나와, 다시 그려도 잠깐 비지 않음(2026-12-30 사용자 "이 창은 아직 깜박여")
  cv.width = W2 * dpr; cv.height = H * dpr; cv.style.height = H + 'px'; if (cv.style.backgroundImage) requestAnimationFrame(function () { cv.style.backgroundImage = ''; });      // 적어 둔 그림(매매일지 snapHtml)은 새 그림이 나온 뒤에 치움
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W2, H);
  return { g: g, W2: W2, H: H };
}
// 지금 바탕(밝게·어둡게)에 맞는 색
function cvInk() { return { fg: cssv('--fg'), mut: cssv('--mut'), line: cssv('--line'), buy: cssv('--buy'), sell: cssv('--sell'), maC: cssv('--ma'), seg: cssv('--seg'), card: cssv('--card') || '#fff' }; }
// 곧은 선 하나 · 글자 크기와 굵기('bold 10px')
function cvLine(g, x1, y1, x2, y2) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
function fnt(g, s) { g.font = s + ' -apple-system,sans-serif'; }
// 가리킨 달의 값 상자: 그래프를 가리지 않게 바로 아래 두 줄로(폰·PC 같음). head 머리 글 · v [시, 고, 저, 종, 거래량] · prev 전달 종가 · m6, m10 그달 이평(없으면 null) · us 미국
function barTip(cv, head, v, prev, m6, m10, us) {
  var c = v[3], px = function (x) { return pxS(x, us); }, row = function (l, a, p) { return '<div><span>' + l + '</span><span>' + a + (p ? ' ' + p : '') + '</span></div>'; };
  var than = function (x) { var r = c / x - 1; return '<span style="color:var(--' + (r >= 0 ? 'buy' : 'sell') + ')">' + (r >= 0 ? '+' : '') + (r * 100).toFixed(1) + '%</span>'; };
  if (!cv._info) { cv._info = document.createElement('div'); cv._info.className = 'cinfo'; cv.insertAdjacentElement('afterend', cv._info); }
  cv._info.innerHTML = '<div class="ci-h">' + head + '</div><div class="ci-g">' + row('시가', px(v[0])) + row('종가', '<b>' + px(c) + '</b>') + row('고가', px(v[1])) + row('저가', px(v[2])) +
    (prev ? row('전월 대비', '', than(prev)) : '') + (v[4] > 0 ? row('거래대금', '≈ ' + bigNum(v[4] * c, us)) + row('거래량', pgNum(Math.round(v[4])) + '주') : '') +
    (m6 != null ? row('6이평', px(m6), than(m6)) : '') + (m10 != null ? row('10이평', px(m10), than(m10)) : '') + '</div>';
  cv._info.style.display = 'block';
}

//@deal 매매일: 그 달(202701)의 한국 마지막 거래일 D. 미국은 D 아침 06:00에 끝난 종가로, 한국은 D 15:20 값으로 정함(2027-01-01 사용자가 확정, notes/13). 서버 signal.gs dealDay_와 같아야 함(시험 timing_test.js)
function dealDay(ym) {                   // → 'YYYY-MM-DD'(말일 앞의 마지막 평일, 12월 31일은 한국 장이 쉼)
  var y = Math.floor(ym / 100), m = ym % 100, d = new Date(Date.UTC(y, m, m === 12 ? -1 : 0)); while (d.getUTCDay() % 6 === 0) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function dealAt(ym, hm, n) { return Date.now() >= Date.parse(dealDay(ym) + 'T' + hm + ':00+09:00') + (n || 0) * 864e5; }      // 지금이 매매일 hm(한국 시각)의 n일 뒤보다 늦은가
function usTaxYear(ym) { return Math.floor(ym / 100) + (ym % 100 === 12 ? 1 : 0); }      // 미국 주식을 판 달 → 양도세가 어느 해 몫인가. 세금은 결제일로 가르고 한국 결제는 2영업일 뒤라, 12월 매매일(D) 밤에 판 것은 다음 해 몫(2027-01-02)
function usTaxYearD(day) { var d = new Date(day + 'T00:00:00Z'), n = 2; while (n) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) n--; } return d.getUTCFullYear(); }      // 실제로 판 날짜(YYYY-MM-DD)로: 2영업일 뒤 결제일의 해(12/29에 팔면 그해, 12/30이면 다음 해)
// 시트 값이 그 달 매매를 정한 것인가. us = 미국, up = 그 시장을 갱신한 때('YYYY-MM-DD HH:MM'), day = 그 종목의 기준일
function dealSet(us, up, day, ym) { return us ? String(up || '') >= dealDay(ym) + ' 06' : String(day || '') >= dealDay(ym); }

//@ix 비교 지수를 우리 장부와 같은 조건으로 셈하기(2027-01-02 사용자 "최대한 현실과 같게 하고 비교 대상도 같게"): 실제 ETF를 같은 달·같은 돈·원화로 사고, 수수료·환전·배당세·종합과세를 뺌. 매매일지와 tools/learn(11_site.js·ad9.js, common.js의 pagePart)이 같이 씀. B = bench.json, k = ks·sp·nq, fxOf(ym) = 그달 환율
function ixPrev(ym) { ym = +ym; return String(ym % 100 === 1 ? ym - 89 : ym - 1); }      // 전달
function finExtra(F, wh, K) {      // 금융소득종합과세 추가 납부액(백테스트와 같은 계산): 금융소득 F가 전부 소득이라고 보고 (2,000만원×14% + (초과분−기본공제)×누진세율)×1.1 − 이미 뗀 세금 wh. K = costs.json의 kr
  if (!K || !(F > 0)) return 0; var T = K.fin_threshold || 20000000; if (F <= T) return 0;
  var b = Math.max(0, F - T - (K.fin_basic_ded || 0)), tx = 0, lo = 0, br = K.fin_brackets || [[14e6, .06], [50e6, .15], [88e6, .24], [150e6, .35], [300e6, .38], [500e6, .40], [1e9, .42], [1e18, .45]];
  br.forEach(function (x) { if (b > lo) tx += (Math.min(b, x[0]) - lo) * x[1]; lo = x[0]; });
  return Math.max(0, (T * 0.14 + tx) * (1 + (K.fin_local || 0.1)) - (wh || 0));
}
function ixKrw(B, k, ym, fxOf) { var c = B && B[k] && B[k][ym], f = k === 'ks' ? 1 : fxOf(ym); return c && f ? c * f : null; }      // 그달 말 값(미국은 그달 환율로 원화)
function ixGrow(B, k, ym, fxOf) {  // 그달: {g 몇 배(원화), d 배당(세전, 전달 평가금의 몇 배), t 배당세율, f 사거나 팔 때 비용(미국은 환전까지), r 배당으로 다시 살 때 비용}. 비용·배당 자료가 없는 옛 bench.json이면 비용 없이
  var pv = ixPrev(ym), a = ixKrw(B, k, ym, fxOf), b = ixKrw(B, k, pv, fxOf), us = k !== 'ks', K = B.costs && B.costs[us ? 'us' : 'kr'], g = a != null && b != null ? a / b : null;
  return { g: g, d: g != null && K ? (B[k + 'D'][ym] || 0) * (us ? g / (B[k][ym] / B[k][pv]) : 1) : 0, t: us ? 0.15 : 0.154, f: K ? K.commission + (us ? K.fx_spread : 0) : 0, r: K ? K.commission : 0 };
}
function ixAcct(B, k, yms, pay0, pay, fxOf) {      // 달 yms마다 돈을 넣어(첫 달 pay0, 그 뒤 pay) 지수 k만 사 모은 계좌 {달: {value 평가금, dep 낸 돈, r 그달 수익률, whole 첫 달부터 이어짐}}. 팔지 않으니 거래세·양도세는 없음(우리 쪽도 안 판 종목은 세금 전)
  var out = {}, V = null, dep = 0, fin = {};
  yms.forEach(function (ym, i) {
    var p = i ? pay : pay0, q = ixGrow(B, k, ym, fxOf), Y = +ym.slice(0, 4), was = V, y = fin[Y] || (fin[Y] = { F: 0, wh: 0 }), bill = 0; dep += p;
    if (was == null || q.g == null) V = ixKrw(B, k, ym, fxOf) == null ? null : p * (1 - q.f);
    else { var got = was * q.d, tax = got * q.t; y.F += got; y.wh += tax; if (ym.slice(4) === '05' && fin[Y - 1]) bill = finExtra(fin[Y - 1].F, fin[Y - 1].wh, B.costs && B.costs.kr); V = was * q.g - tax - (got - tax) * q.r + (p - bill) * (1 - q.f); }
    if (V != null) out[ym] = { value: V, dep: dep, r: was != null && q.g != null ? (V - p) / was - 1 : null, whole: i === 0 || !!(out[ixPrev(ym)] || {}).whole };
  });
  return out;
}
function ixTrade(B, k, from, to, fxOf, sf) {       // 지수 k를 from달 말에 1만큼 사서 to달 말에 팜 → {gain 사고판 차익(양쪽 비용 뺌), div 그동안 받은 배당(세금 뗌)}. sf = 팔 때 비용(없으면 살 때와 같음). 자료가 없으면 null
  var v = null, div = 0, q = ixGrow(B, k, String(from), fxOf);
  if (ixKrw(B, k, String(from), fxOf) == null || ixKrw(B, k, String(to), fxOf) == null) return null; v = 1 - q.f;
  for (var ym = +from; ym < +to;) { ym = ym % 100 === 12 ? ym + 89 : ym + 1; q = ixGrow(B, k, String(ym), fxOf); if (q.g == null) return null; div += v * q.d * (1 - q.t); v *= q.g - q.d; }
  return { gain: v * (1 - (sf == null ? q.f : sf)) - 1, div: div };
}

//@chk 새 판 확인 켜기: 열고 3초 뒤·돌아올 때 옆 판 파일(index = version.txt, 그 밖 = 이름.ver.txt)이 이 파일의 판(pb)과 다르면 한 번만 새로 받아 새로고침(공통 pgVer).
// 쓰는 중(입력 칸에 치는 중·점수 창이 열림)이면 끝나자마자(2026-12-19 사용자 "가계부에 했던거")
function pgBusy() { return pgTyping() || !!document.querySelector('#sc-modal.open') || !!(window.pgDraft && pgDraft()); }   // 새로고침하면 안 되는 때(칸에 적는 중·점수 창이 열림·커서는 뺐지만 적어 둔 것이 남음 = 쪽이 정한 pgDraft). 매매일지의 장부 확인(keptChk)도 씀
function verOn(pb) {
  var n = location.pathname.split('/').pop(), f = !n || n === 'index.html' ? 'version.txt' : n.replace(/\.html?$/, '') + '.ver.txt';
  function chk() { pgVer({ ver: pb, file: f, key: 'ssBuild' + f, busy: pgBusy }); }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') chk(); });
  addEventListener('pageshow', function (e) { if (e.persisted) { pgVer.t = 0; chk(); } }); setTimeout(chk, 3000);
}
