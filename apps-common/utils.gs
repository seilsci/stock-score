// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : utils.gs
// ROLE   : 탭·지금 시각·지문·속성·저장본(캐시)·잠금·자동 실행·웹 앱 응답 도우미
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
function tabGet_(name) {   // 없으면 빈 탭을 만들어 줌(바로 반영해야 이어서 API로 쓸 수 있음)
  var ss = ss_(), sh = ss.getSheetByName(name); if (!sh) { sh = ss.insertSheet(name); SpreadsheetApp.flush(); } return sh;
}
// 탭 만들기(처음 한 번, 탭을 지웠을 때). 이미 있으면 그대로 둠. 탭 표 K = {sheet: 탭 이름, key: SNAP_ 열쇠, cols: 머리글, text?: {열 번호: 서식}, seed?: 처음 넣을 줄들을 주는 함수}
function tabNew_(K) {
  withLock_(function () {   // 둘이 한꺼번에 만들지 않게
    if (ss_().getSheetByName(K.sheet)) return;
    var sh = tabGet_(K.sheet), nc = K.cols.length, seed = K.seed ? K.seed() : [];
    // 칸을 하나씩 부르는 까닭: 탭을 처음 만들 때 한 번뿐이고, 서식을 넣을 열이 한두 개
    for (var c in K.text) sh.getRange(1, Number(c), sh.getMaxRows(), 1).setNumberFormat(K.text[c]);
    sh.getRange(1, 1, 1, nc).setValues([K.cols]).setFontWeight('bold');
    if (seed.length) sh.getRange(2, 1, seed.length, nc).setValues(seed);
    sh.setFrozenRows(1); SpreadsheetApp.flush();
  });
}

// ---------- 지금 시각(항상 한국) ----------
function tz_() { return KST_; }
function kst_(ms, fmt) { return Utilities.formatDate(new Date(ms === undefined || ms === null ? Date.now() : ms), KST_, fmt || 'yyyy-MM-dd HH:mm'); }   // ms를 비우면 지금
function today_(k) { return kst_(Date.now() + (k || 0) * 864e5, 'yyyy-MM-dd'); }   // 오늘에서 k일 뒤
// 화면 맨 위에 보여 줄 시간대: 시트·스크립트 모두 한국이면 'KST', 아니면 실제 이름(⚠)
// 시트에 물으면 90~190ms라 물은 답을 속성에 적어 두고 씀. 4시간마다 미리 계산할 때(ask) 다시 물음
function tzLabel_(ask) {
  var P = props_(), a = '', b = '', v; if (!ask && P.TZ_LABEL) return P.TZ_LABEL;
  try { a = ss_().getSpreadsheetTimeZone(); } catch (e) {} try { b = Session.getScriptTimeZone(); } catch (e) {}
  v = a === KST_ && b === KST_ ? 'KST' : '⚠ 시간대 시트 ' + (a || '?') + ' · 스크립트 ' + (b || '?');
  try { if (P.TZ_LABEL !== v) propsPut_({ TZ_LABEL: v }); } catch (e) { console.log('시간대 적기 실패(다음에 다시): ' + e); } return v;
}

// ---------- 지문(자료가 그대로인지 견줄 때, 암호용 아님) ----------
// FNV-1a 32비트. 이어서 셈할 때는 앞에서 받은 h를 넘김
function hash_(s, h) { if (h === undefined) h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h; }
function sig_(s) { return s.length.toString(36) + '.' + (hash_(s) >>> 0).toString(36); }   // 글자 수.지문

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
// 한 번 다녀오는 데 30~60ms(2026-12-23 잼) → 읽기·넣기·버리기 모두 한 번씩만 다녀옴
// 한 칸에 100KB까지라 나눠 저장: key_0, key_1 … 칸마다 앞머리 '판|칸 수|세대|'(판 = 한 번에 넣은 것끼리 같은 번호), 이어 붙이면 '꼬리표 글자 수:꼬리표' + 자료
// 세대(keyGen) = 시트가 바뀔 때마다 새로 적는 번호. 저장본에는 시트를 읽기 '전에' 본 세대가 적혀 있고, 지금 세대와 다르면 없는 것으로 봄
//   → 계산하는 동안 다른 저장이 끼어들었으면 넣어도 쓰이지 않고(저장 전 자료가 안 남음), 버릴 때는 번호만 새로 적으면 됨
// 없는 것으로 보는 때는 그 밖에: 칸이 빠졌거나 판이 섞임(덮어쓰는 중) · 꼬리표가 다름(코드·날짜가 바뀜)
var CACHE_SEC_ = 21600, CACHE_CHUNK_ = 30000;   // 칸 하나의 글자 수: 한글은 글자당 3바이트 → 3만 자 = 90KB(9만 자로 두면 한글이 많은 자료는 저장이 조용히 실패)
var CACHE_ONCE_ = 16;                           // 몇 칸인지 모르고 처음에 같이 달라고 하는 칸 수(48만 자까지 한 번에). 없는 칸을 달라고 해도 더 느리지 않음
// → {gen: 지금 세대(cachePut_에 넘김), str: 저장본 글자(없으면 null), also: {칸 이름: 값}}
// genKey = 다른 저장본의 세대를 따를 때(그것을 버리면 이것도 없는 것이 됨) · also = 같은 걸음에 같이 읽을 다른 칸 이름들
function cacheGet_(key, tag, genKey, also) {
  var gk = genKey || key, C = { gen: '', str: null, also: {} };
  cacheDo_(function (cache) {
    var got = cache.getAll([gk + 'Gen'].concat(cacheKeys_(key, 0, CACHE_ONCE_), also || [])), m = /^\w+\|(\d+)\|(\w+)\|/.exec(got[key + '_0'] || '');
    (also || []).forEach(function (k) { C.also[k] = got[k]; });
    C.gen = got[gk + 'Gen'] || genDrop_(gk);   // 세대가 없으면(6시간 지남) 지금 새로 적음: 시트를 읽기 전이라 그 뒤의 변경은 꼭 이 번호를 바꿈
    if (!m || m[2] !== C.gen) return;
    var keys = cacheKeys_(key, 0, Number(m[1])), more = keys.slice(CACHE_ONCE_), h = m[0], t = cacheTag_(tag), s;
    if (more.length) Object.assign(got, cache.getAll(more));   // 두 번 다녀오는 까닭: 48만 자가 넘는 자료(주식 그래프)
    if (!keys.every(function (k) { return String(got[k] || '').slice(0, h.length) === h; })) return;
    s = keys.map(function (k) { return got[k].slice(h.length); }).join('');
    if (s.slice(0, t.length) === t) C.str = s.slice(t.length);
  });
  return C;
}
// gen = 시트를 읽기 전에 받은 세대(cacheGet_().gen·gen_·genDrop_). 안 주면 새 세대로 = 옛 저장본 버리기와 새 저장본 넣기를 한 걸음에(시트에 쓴 뒤 메모리에 있는 새 자료를 바로 넣을 때)
function cachePut_(key, str, tag, gen) {
  var put = {}; if (gen === undefined) gen = put[key + 'Gen'] = cacheNo_();
  var parts = chunks_(cacheTag_(tag) + str, CACHE_CHUNK_), h = cacheNo_() + '|' + parts.length + '|' + gen + '|';
  parts.forEach(function (p, i) { put[key + '_' + i] = h + p; });
  cacheDo_(function (cache) { cache.putAll(put, CACHE_SEC_); });
}
function cacheKeys_(key, a, b) { var o = []; for (; a < b; a++) o.push(key + '_' + a); return o; }
function cacheTag_(t) { t = t === undefined ? '' : String(t); return t.length + ':' + t; }
function cacheNo_() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function gen_(key) { return cacheDo_(function (c) { return c.get(key + 'Gen'); }) || genDrop_(key); }   // 지금 세대(없으면 새로)
function genDrop_(key) { var g = cacheNo_(); cacheDo_(function (c) { c.put(key + 'Gen', g, CACHE_SEC_); }); return g; }   // 저장본 버림 = 새 세대(시트를 고친 쪽이 부름)
// 저장본을 쓰는 곳은 모두 이것으로: 구글 캐시가 잠깐 안 되면 한 번 더 해 보고, 그래도 안 되면 없는 셈 치고(d를 돌려주고) 요청은 그대로 함
// 까닭: 시트에는 이미 써졌는데 저장본을 못 버려 '오류'로 답하면, 다시 눌러 두 번 저장됨(2026-12-22)
function cacheDo_(fn, d) {
  for (var k = 0; k < 2; k++) try { return fn(CacheService.getScriptCache()); } catch (e) { console.log('저장본이 안 됨' + (k ? '(없는 셈 치고 계속)' : ' → 한 번 더') + ': ' + e); }
  return d;
}

// ---------- 잠금 ----------
// 늘 스크립트 잠금 하나만 씀: 문서 잠금(getDocumentLock)은 부르는 곳에 따라 비어 있을 수 있고(구글 문서: 웹 앱이면 null), 두 가지를 섞어 쓰면 화면의 저장과 자동 실행·메뉴가 서로를 못 막음
// 이 시트의 저장이 한 번에 하나씩만 되게 하고 fn을 부름.
// 시트에 다 반영(flush)하는 것은 기존 방식(SpreadsheetApp)으로 쓴 함수가 끝에서 스스로 함(API로 쓴 것은 바로 반영됨) → 여기서는 쓰다가 멈췄을 때만. 늘 부르지 않는 까닭: 바뀐 것이 없어도 55~114ms(2026-12-23 잼)
// 잠근 안에서 또 부르면 그대로 실행(안쪽이 먼저 풀어 버리지 않게). fn이 돌려준 값을 그대로 돌려줌
var LOCKED_ = false;
function withLock_(fn, ms) { return lockRun_(fn, ms, true); }
function tryLock_(fn, ms) { return lockRun_(fn, ms, false); }   // 못 잡으면 fn을 안 부르고 undefined(자동 실행용)
// 저장 함수 한 벌: 잠금 → fn(시트에 씀) → 저장본 key 버림 → 풂. 저장본은 꼭 '쓴 뒤에' 버림
// (먼저 버리면 그 사이 연 화면이 옛 시트를 읽어 저장본에 다시 넣음). fn이 오류로 멈춰도 저장본은 버림
function lockSave_(key, fn, ms) { return lockRun_(fn, ms, true, key); }
// 잠그고 fn을 돌림. 이미 이 실행이 잠갔으면 그대로 돌림. must면 못 잠갔을 때 오류, 아니면 undefined. key = 사용자마다가 아니라 일마다 따로 잠글 때의 이름
function lockRun_(fn, ms, must, key) {
  var lock = null, err = null, v;
  if (LOCKED_ && !key) return fn();
  if (!LOCKED_) {
    lock = LockService.getScriptLock();
    if (!lock.tryLock(ms || 20000)) { if (must) throw new Error('다른 저장이 아직 끝나지 않았어요. 잠시 뒤 다시 해 주세요.'); return undefined; }
    LOCKED_ = true;
  }
  try { v = fn(); } catch (e) { err = e; }
  try { if (err) SpreadsheetApp.flush(); if (key) genDrop_(key); } catch (e) { err = err || e; }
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
