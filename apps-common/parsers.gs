// =====================================================
// 공통 서버 파일 — 가계부·할 일(household-ledger)·항공권(flight-tracker)·주식(stock-score) 서버가 똑같이 씀
// FILE   : parsers.gs
// ROLE   : 시트 칸·화면에서 온 글자를 날짜·달·숫자로 읽는 규칙 한 벌(같은 글자는 어디서나 같게 읽힘)
// RULES  : 읽기만 한다. 틀린 값을 거절하는 것은 precheck.gs
//          칸 날짜는 Sheets API면 일련번호(숫자), SpreadsheetApp이면 Date, 사람이 글자로 적었으면 글자 → 셋 다 받는다
// NOTE   : 원본은 household-ledger/apps-common/ — 다른 저장소에서는 고치지 않는다(tools/dev/common_sync.py --apply가 복사)
// =====================================================

// ---------- 글자·숫자 ----------
function blank_(v) { return v === '' || v === null || v === undefined; }
function txt_(v) { return v === null || v === undefined ? '' : String(v).trim(); }
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function jsonOf_(s) { try { return JSON.parse(s); } catch (e) { return null; } }   // JSON 글자 → 값, 깨졌거나 비었으면 null
// 긴 글을 n자씩 나눔(칸·저장본 한 칸의 글자 수 한도). 그림 글자(두 칸짜리)는 가운데를 자르지 않음 — 반쪽만 저장하면 깨짐
function chunks_(s, n) { var o = []; for (var i = 0, j; i < s.length; i = j) { j = Math.min(s.length, i + n); if (j < s.length && /[\uD800-\uDBFF]/.test(s.charAt(j - 1))) j--; o.push(s.slice(i, j)); } return o; }
function amt_(v) { return typeof v === 'number' ? v : Number(txt_(v).replace(/[^\d.-]/g, '')); }   // '1,234원' → 1234, 빈칸 → 0, '-'처럼 숫자가 아니면 NaN(거절은 needAmt_)

// ---------- 날짜 모양 ----------
function isYmd_(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s); }   // 'YYYY-MM-DD' 모양인지만(있는 날짜인지는 isDay_)
function isYm_(s) { return /^\d{4}-\d{2}$/.test(s); }
function isDay_(s, lunar) {   // 진짜 있는 날짜인지(2026-02-31이면 아님). lunar면 음력: 달마다 30일까지
  if (!isYmd_(s)) return false;
  var m = String(s).split('-').map(Number), last = m[1] >= 1 && m[1] <= 12 ? (lunar ? 30 : new Date(Date.UTC(m[0], m[1], 0)).getUTCDate()) : 0;
  return m[2] >= 1 && m[2] <= last;
}
function ymdOf_(y, m, d) { return y + '-' + pad2_(m) + '-' + pad2_(d); }

// ---------- 일련번호(1899-12-30 기준 일수, 시간대 계산 없음) ----------
function sYmd_(n) { var d = new Date(Math.round((n - 25569) * 864e5)); return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }   // → [년, 월, 일]
function sOf_(y, m, d) { return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 864e5); }
function ser_(s) { var p = String(s).split('-'); return sOf_(Number(p[0]), Number(p[1]), Number(p[2])); }   // 'YYYY-MM-DD' → 일련번호
function serYmd_(n) { var a = sYmd_(n); return ymdOf_(a[0], a[1], a[2]); }                                    // 일련번호 → 'YYYY-MM-DD'
function serial_(v) { return typeof v === 'number' ? Math.floor(v) : v instanceof Date ? ser_(cellDay_(v)) : null; }   // 칸 값 → 그날 일련번호(시각이 붙어 있으면 뗌, 날짜가 아니면 null)

// ---------- 시트 칸 날짜 ----------
// Date로 읽히는 칸은 '시트 시간대'로 읽고 써야 하루가 밀리지 않음(스크립트 자정 = 다른 시간대 시트에선 전날)
var SHTZ_ = null;
function sheetTz_() { if (!SHTZ_) { try { SHTZ_ = ss_().getSpreadsheetTimeZone() || tz_(); } catch (e) { SHTZ_ = tz_(); } } return SHTZ_; }
function dayDate_(y, m, d) { return Utilities.parseDate(Number(y) + '-' + Number(m) + '-' + Number(d), sheetTz_(), 'yyyy-M-d'); }   // 시트 시간대 자정
function ymdDate_(s) { var p = String(s).split('-'); return dayDate_(p[0], p[1], p[2]); }
function cellDay_(d) { return Utilities.formatDate(d, sheetTz_(), 'yyyy-MM-dd'); }   // Date만
function cellYmd_(v) {   // 칸 값 → 'YYYY-MM-DD'(날짜로 볼 수 없는 숫자는 '', 글자는 그대로)
  if (typeof v === 'number') return v > 20000 && v < 80000 ? serYmd_(v) : '';
  return v instanceof Date ? cellDay_(v) : txt_(v);
}
function cellYm_(v) { return typeof v === 'number' || v instanceof Date ? cellYmd_(v).slice(0, 7) : txt_(v); }   // 칸 값 → 'YYYY-MM'(글자는 그대로)
function cellTime_(v) {   // 칸 값 → 'YYYY-MM-DD HH:mm'(글자는 그대로). 글자로 적은 시각도 시트가 날짜로 바꿔 두면 일련번호나 Date로 옴(2026-12-15 항공권 첫 줄이 화면에서 빠졌음)
  if (typeof v === 'number' && v > 20000) return Utilities.formatDate(new Date(Math.round((v - 25569) * 86400) * 1000), 'UTC', 'yyyy-MM-dd HH:mm');
  return v instanceof Date ? Utilities.formatDate(v, sheetTz_(), 'yyyy-MM-dd HH:mm') : txt_(v);
}

// ---------- 달 'YYYY-MM' ----------
function ym_(d) { return Utilities.formatDate(d || new Date(), tz_(), 'yyyy-MM'); }   // 비우면 이번 달(한국)
function ymIndex_(s) { return Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1; }
function ymFromIndex_(i) { return Math.floor(i / 12) + '-' + pad2_(i % 12 + 1); }
function ymAdd_(s, k) { return ymFromIndex_(ymIndex_(s) + k); }   // k달 뒤(−면 앞)
function monthEnd_(s) { return new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)), 0); }   // 그달 말일 0시
