// =====================================================
// 주식 서버
// FILE   : score.gs
// ROLE   : 월봉 → 점수 0~100(학습한 모델로 '크게 벌 돌파'일수록 높게, 학습 표본 가운데 몇 % 자리인지)
// RULES  : 모델은 PC에서 학습해 저장소에 올린 것(tools/learn/result)을 받아 씀. 지표 계산(feats_)은 tools/learn/3_build.js와 같아야 한다
//          화면의 점수 풀이(tools/pages/local.js, 목록·매매일지가 같이 씀)도 같은 식이라 여기를 바꾸면 같이 — 같은지 `node tools/test/score_same.js`
// =====================================================

function avg_(a) { var t = 0; a.forEach(function (x) { t += x; }); return t / a.length; }
function highOf_(L) { return Math.max.apply(null, L.map(function (x) { return x.high; })); }

// 트리 모델(gbm.json)이 올라와 있으면 그것, 없으면 선형 모델(weights.json). 잠깐 안 받아지면 세 번까지, 그래도 안 되면 이 실행의 점수는 빈칸(null)
var MODEL_;
// 점수 모델(저장소의 결과 파일). 한 번 실행하는 동안 한 번만 받음
function model_() {
  if (MODEL_ !== undefined) return MODEL_;
  var get = function (f) { return jsonOf_(fetchAll_(['https://raw.githubusercontent.com/seilsci/stock-score/main/tools/learn/result/' + f + '.json'])[0]); }; MODEL_ = null;
  for (var n = 0; n < 3 && !MODEL_; n++) { if (n) Utilities.sleep(1000); MODEL_ = get('gbm') || get('weights'); }
  return MODEL_;
}

function scoreMonthly_(mon, s) {   // mon = 돌파 달이 마지막인 월봉, 25달이 안 되면 ''
  var M = mon.length >= 25 ? model_() : null; if (!M || !M.pct || !M.pct.length) return '';
  var F = feats_(mon, s), val = function (p) { var v = F[p.f]; return v == null || isNaN(v) ? p.m : Math.min(p.hi, Math.max(p.lo, v)); }, raw;   // 지표를 모델 범위로 자름, 빈 값은 평균
  if (M.trees) {   // 트리: 모든 나무의 값을 더함
    var x = M.feats.map(val); raw = M.init;
    M.trees.forEach(function (T) { var i = 0; while (T.f[i] >= 0) i = x[T.f[i]] <= T.t[i] ? T.l[i] : T.r[i]; raw += T.v[i]; });
  } else raw = M.feats.reduce(function (t, p) { return t + ((val(p) - p.m) / p.sd) * p.w; }, M.b);   // 선형: 표준화해서 가중 합
  var lo = 0, hi = M.pct.length - 1; while (lo < hi) { var mid = (lo + hi) >> 1; if (M.pct[mid] < raw) lo = mid + 1; else hi = mid; }   // 몇 % 자리인지
  return Math.round(lo / (M.pct.length - 1) * 100);
}

// 학습 지표(이름은 3_build.js와 같음). i = 마지막 달(돌파 달)
function feats_(mon, s) {
  var i = mon.length - 1, k, j, last = mon[i], c = closes_(mon), v = mon.map(function (x) { return x.vol || 0; }), ma = c.map(function (x, n) { return maAt_(c, n, 10); }), above = c.map(function (x, n) { return ma[n] === null ? null : x > ma[n]; });
  var lr = []; for (k = i - 11; k <= i; k++) lr.push(Math.log(c[k] / c[k - 1]));
  var lm = avg_(lr), volat = Math.sqrt(lr.reduce(function (t, x) { return t + (x - lm) * (x - lm); }, 0) / 12);
  var cross = 0, ab = 0; for (k = i - 24; k < i; k++) { if (above[k] !== above[k - 1]) cross++; if (above[k]) ab++; }
  var below = 0; for (k = i - 1; k >= 0 && above[k] === false; k--) below++;
  var up = 0, mu = 0; for (k = i - 5; k <= i; k++) { if (c[k] > c[k - 1]) up++; if (ma[k] > ma[k - 1]) mu++; }
  var pf = 0; for (k = Math.max(11, i - 36); k < i - 1; k++) if (c[k - 1] <= ma[k - 1] && c[k] > ma[k]) for (j = k + 1; j <= Math.min(k + 3, i - 1); j++) if (!above[j]) { pf++; break; }   // 최근 3년 안에 돌파했다가 3달 안에 꺾인 횟수
  var ma12 = maAt_(c, i, 12), ma60 = i >= 59 ? maAt_(c, i, 60) : ma12, v12 = avg_(v.slice(i - 12, i)), hl = (last.high - last.low) || 1;
  return {
    gap: c[i] / ma[i] - 1, slope1: ma[i] / ma[i - 1] - 1, slope3: ma[i] / ma[i - 3] - 1, slope6: ma[i] / ma[i - 6] - 1,
    cross24: cross, below: below, above24: ab / 24, c_ma12: c[i] / ma12 - 1, ma10_ma24: ma[i] / maAt_(c, i, 24) - 1, c_ma60: c[i] / ma60 - 1,
    vol: Math.log((last.vol + 1) / ((v12 || 1) + 1)), vol3: Math.log((avg_(v.slice(i - 2, i + 1)) + 1) / ((avg_(v.slice(i - 14, i - 2)) || 1) + 1)), vol_max36: last.vol / (Math.max.apply(null, v.slice(Math.max(0, i - 36), i)) || 1),
    body: (c[i] - last.open) / last.open, upwick: (last.high - Math.max(last.open, c[i])) / hl, lowwick: (Math.min(last.open, c[i]) - last.low) / hl, range: hl / last.open, close_pos: (c[i] - last.low) / hl,
    ret1: c[i] / c[i - 1] - 1, ret3: c[i] / c[i - 3] - 1, ret12: c[i] / c[i - 12] - 1,
    high24: c[i] / highOf_(mon.slice(i - 24, i)) - 1, dd36: c[i] / highOf_(mon.slice(Math.max(0, i - 36), i)) - 1, hi12_break: c[i] >= highOf_(mon.slice(i - 12, i)) ? 1 : 0,
    volat12: volat, idx_above: 0, idx_slope: 0, idx_ret12: 0, us: s.market === 'US' ? 1 : 0, etf: s.type === 'stock' ? 0 : 1, turn: Math.log10(v12 * c[i] + 1),
    up6: up, ma_up6: mu, prev_fail: pf, gap_prev: c[i - 1] / ma[i - 1] - 1
  };
}
