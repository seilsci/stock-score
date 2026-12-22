// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : utils.gs
// ROLE   : 탭·지금 시각·속성·저장본(캐시)·잠금·자동 실행·웹 앱 응답 도우미
// RULES  : 서버마다 다른 규칙(분류·점수·여정 등)은 넣지 않는다
//          맨 위 변수는 다른 파일 이름을 쓰지 않는다(파일마다 따로 읽혀 아직 없을 수 있음)
// NOTE   : 원본은 household-ledger/apps-common/ — 다른 저장소에서는 고치지 않는다(tools/dev/common_sync.py --apply가 복사)
// =====================================================

var KST_ = 'Asia/Seoul';   // 스크립트·시트·화면 모두 한국 시간(2026-12-11 사용자 "모든 타임존을 KST로")
var CHECK = '✔';           // 체크칸에 적히는 글자

// ---------- 탭 ----------
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name) {   // 탭이 없으면 'null의 …' 대신 어느 탭이 없는지 알림
  var sh = ss_().getSheetByName(name); if (!sh) throw new Error("'" + name + "' 탭이 없어요."); return sh;
}
function tabGet_(name) { var ss = ss_(); return ss.getSheetByName(name) || ss.insertSheet(name); }   // 없으면 빈 탭을 만들어 줌
// 탭 만들기(처음 한 번, 탭을 지웠을 때). 이미 있으면 그대로 둠. 탭 표 K = {sheet: 탭 이름, key: SNAP_ 열쇠, cols: 머리글, text?: {열 번호: 서식}, seed?: 처음 넣을 줄들을 주는 함수}
function tabNew_(K) {
  withLock_(function () {   // 둘이 한꺼번에 만들지 않게
    if (ss_().getSheetByName(K.sheet)) return;
    var sh = tabGet_(K.sheet), nc = K.cols.length, seed = K.seed ? K.seed() : [];
    for (var c in K.text) sh.getRange(1, Number(c), sh.getMaxRows(), 1).setNumberFormat(K.text[c]);
    sh.getRange(1, 1, 1, nc).setValues([K.cols]).setFontWeight('bold');
    if (seed.length) sh.getRange(2, 1, seed.length, nc).setValues(seed);
    sh.setFrozenRows(1);
  });
}

// ---------- 지금 시각(항상 한국) ----------
function tz_() { return KST_; }
function kst_(ms, fmt) { return Utilities.formatDate(new Date(ms === undefined || ms === null ? Date.now() : ms), KST_, fmt || 'yyyy-MM-dd HH:mm'); }   // ms를 비우면 지금
function today_(k) { return kst_(Date.now() + (k || 0) * 864e5, 'yyyy-MM-dd'); }   // 오늘에서 k일 뒤
// 화면 맨 위에 보여 줄 시간대: 시트·스크립트 모두 한국이면 'KST', 아니면 실제 이름(⚠)
function tzLabel_() {
  var a = '', b = ''; try { a = ss_().getSpreadsheetTimeZone(); } catch (e) {} try { b = Session.getScriptTimeZone(); } catch (e) {}
  return a === KST_ && b === KST_ ? 'KST' : '⚠ 시간대 시트 ' + (a || '?') + ' · 스크립트 ' + (b || '?');
}

// ---------- 스크립트 속성 ----------
var REQ_P_ = null;   // 이번 실행 동안 쓸 속성 전부. 웹 앱 요청·자동 실행 맨 처음에 propsRun_이 한 번 읽어 둠 → 같은 실행에서 다시 안 읽음
function propsRun_() { REQ_P_ = props_(true); return REQ_P_; }
function props_(fresh) { return (!fresh && REQ_P_) || PropertiesService.getScriptProperties().getProperties(); }   // 그 사이 다른 실행이 바꿨을 수 있는 것은 props_(true)로 새로 읽음
// 바꿀 속성을 모아 한 번에 씀. 빈 값은 지움(빈 값을 남겨 두면 편집기의 속성 화면이 저장을 막음, 2026-12-14)
function propsPut_(o) {
  var pr = PropertiesService.getScriptProperties(), set = {}, n = 0;
  for (var k in o) {
    if (blank_(o[k])) { pr.deleteProperty(k); if (REQ_P_) delete REQ_P_[k]; }
    else { set[k] = String(o[k]); n++; if (REQ_P_) REQ_P_[k] = set[k]; }
  }
  if (n) pr.setProperties(set);
}

// ---------- 저장본(캐시, 최대 6시간) ----------
// 한 칸에 100KB까지라 나눠 저장: key = '조각 수|버전|꼬리표', key_버전_0.. = 조각. tag가 다르면(코드·날짜가 바뀜) 없는 것으로.
// 새 값은 조각을 다 넣은 뒤에 key를 바꾸고 옛 조각을 지움 → 덮어쓰는 중에 읽어도 섞인 값을 받지 않음(옛 조각이 지워졌으면 없는 것으로)
var CACHE_SEC_ = 21600, CACHE_CHUNK_ = 30000;   // 조각 글자 수: 한글은 글자당 3바이트 → 3만 자 = 90KB(9만 자로 두면 한글이 많은 자료는 저장이 조용히 실패)
function cacheGet_(key, tag) {
  return cacheDo_(function (cache) {
    var h = String(cache.get(key) || '').split('|'), n = Number(h[0] || 0);
    if (!(n > 0)) return null;
    if (tag !== undefined && h.slice(2).join('|') !== tag) return null;
    var keys = cacheParts_(key, h, n), got = cache.getAll(keys), parts = keys.map(function (k) { return got[k]; });
    return parts.every(function (x) { return x; }) ? parts.join('') : null;
  }, null);
}
function cachePut_(key, str, tag) {
  cacheDo_(function (cache) {
    var h = String(cache.get(key) || '').split('|'), n0 = Number(h[0] || 0);
    var ver = Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36), put = {}, parts = chunks_(str, CACHE_CHUNK_), cnt = parts.length;
    cacheParts_(key, [cnt, ver], cnt).forEach(function (k, j) { put[k] = parts[j]; });
    cache.putAll(put, CACHE_SEC_); cache.put(key, cnt + '|' + ver + (tag !== undefined ? '|' + tag : ''), CACHE_SEC_);
    if (n0 > 0) cache.removeAll(cacheParts_(key, h, n0));
  });
}
// 저장본을 쓰는 곳은 모두 이것으로: 구글 캐시가 잠깐 안 되면 한 번 더 해 보고, 그래도 안 되면 없는 셈 치고(d를 돌려주고) 요청은 그대로 함
// 까닭: 시트에는 이미 써졌는데 저장본을 못 버려 '오류'로 답하면, 다시 눌러 두 번 저장됨(2026-12-22)
function cacheDo_(fn, d) {
  for (var k = 0; k < 2; k++) try { return fn(CacheService.getScriptCache()); } catch (e) { console.log('저장본이 안 됨' + (k ? '(없는 셈 치고 계속)' : ' → 한 번 더') + ': ' + e); }
  return d;
}
function cacheDrop_(key) { cacheDo_(function (cache) { cache.remove(key); }); }
function cacheParts_(key, h, n) { var o = []; for (var i = 0; i < n; i++) o.push(key + '_' + (h[1] ? h[1] + '_' : '') + i); return o; }

// 저장본 세대: 시트가 바뀔 때마다 새 번호. 계산을 시작할 때 번호를 기억했다가(gen_) 끝에 같을 때만 넣음(genPut_)
// → 계산하는 동안 다른 저장이 끼어도 저장 전 자료가 저장본에 남지 않음
function gen_(key) { return cacheDo_(function (c) { return c.get(key + 'Gen'); }) || ''; }
function genNew_(key) { var g = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); cacheDo_(function (c) { c.put(key + 'Gen', g, CACHE_SEC_); }); return g; }
function genDrop_(key) { var g = genNew_(key); cacheDrop_(key); return g; }   // 저장본 버림(시트를 고친 쪽이 부름)
function genPut_(key, str, tag, gen0) {
  if (gen_(key) !== gen0) return false;
  cachePut_(key, str, tag);
  if (gen_(key) === gen0) return true;
  cacheDrop_(key); return false;   // 넣는 사이에 바뀌었으면 되돌림
}

// ---------- 잠금 ----------
// 늘 스크립트 잠금 하나만 씀: 문서 잠금(getDocumentLock)은 부르는 곳에 따라 비어 있을 수 있고(구글 문서: 웹 앱이면 null), 두 가지를 섞어 쓰면 화면의 저장과 자동 실행·메뉴가 서로를 못 막음
// 이 시트의 저장이 한 번에 하나씩만 되게 하고 fn을 부름. 끝나면 쓴 것을 시트에 다 반영(flush)한 뒤에 풂 → 바로 다음 저장이 옛 값을 읽지 않음.
// flush를 늘 부르는 까닭: 기존 방식(SpreadsheetApp)으로 쓴 것이 남아 있을 수 있음. API로만 썼으면 반영할 것이 없어 거의 공짜
// 잠근 안에서 또 부르면 그대로 실행(안쪽이 먼저 풀어 버리지 않게). fn이 돌려준 값을 그대로 돌려줌
var LOCKED_ = false;
function withLock_(fn, ms) { return lockRun_(fn, ms, true); }
function tryLock_(fn, ms) { return lockRun_(fn, ms, false); }   // 못 잡으면 fn을 안 부르고 undefined(자동 실행용)
// 저장 함수 한 벌: 잠금 → fn → 시트에 다 반영 → 저장본 key 버림 → 풂. 저장본은 꼭 '반영한 뒤에' 버림
// (먼저 버리면 그 사이 연 화면이 옛 시트를 읽어 저장본에 다시 넣음). fn이 오류로 멈춰도 저장본은 버림
function lockSave_(key, fn, ms) { return lockRun_(fn, ms, true, key); }
function lockRun_(fn, ms, must, key) {
  var lock = null, err = null, v;
  if (LOCKED_ && !key) return fn();
  if (!LOCKED_) {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(ms || 20000)) { if (must) throw new Error('다른 저장이 아직 끝나지 않았어요. 잠시 뒤 다시 해 주세요.'); return undefined; }
    LOCKED_ = true;
  }
  try { v = fn(); } catch (e) { err = e; }
  try { SpreadsheetApp.flush(); if (key) genDrop_(key); } catch (e) { err = err || e; }
  if (lock) { LOCKED_ = false; lock.releaseLock(); }
  if (err) throw err;
  return v;
}

// ---------- 자동 실행(트리거) ----------
// make = 주기를 정하는 함수, 예: function (t) { return t.everyHours(4); }
function trigHas_(fn) { return ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === fn; }); }
function trigDel_(fn) { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === fn) ScriptApp.deleteTrigger(t); }); }
function trigNew_(fn, make) { make(ScriptApp.newTrigger(fn).timeBased()).create(); }
function trigSet_(fn, make) { trigDel_(fn); trigNew_(fn, make); }   // 있던 것을 지우고 하나만
function trigEnsure_(fn, make) { if (trigHas_(fn)) return false; trigNew_(fn, make); return true; }   // 없을 때만

// ---------- 웹 앱 응답 ----------
function json_(o) { return ContentService.createTextOutput(typeof o === 'string' ? o : JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }   // 글자면 이미 JSON으로 보고 그대로
// 화면·큐가 보낸 {k: 키, fn: 함수 이름, args: [...]} → 스크립트 속성 HH_KEY와 키가 같고 api() 목록에 있는 함수만 부름
// 응답 {ok:true, v: 값, ms: 서버 안에서 걸린 시간} 또는 {ok:false, err: 글}. 요청에 b:1이 있을 때만(배포 확인) 판 번호 b(config.gs의 BUILD_)도 — 다른 저장소가 받는 답 모양은 안 바꿈
function apiPost_(e, api) {
  var t0 = Date.now();
  try {
    var b = JSON.parse(e.postData.contents), P = propsRun_();
    if (!P.HH_KEY) return json_({ ok: false, err: '키가 설정되지 않았어요(스크립트 속성 HH_KEY)' });
    if (!b || b.k !== P.HH_KEY) return json_({ ok: false, err: 'badkey' });
    var A = api(); if (!Object.prototype.hasOwnProperty.call(A, b.fn)) return json_({ ok: false, err: '허용되지 않은 요청' });
    var v = A[b.fn].apply(null, b.args || []);
    return json_({ ok: true, v: v === undefined ? null : v, ms: Date.now() - t0, b: b.b ? BUILD_ : undefined });
  } catch (err) { return json_({ ok: false, err: String(err && err.message || err) }); }
  finally { REQ_P_ = null; }
}
