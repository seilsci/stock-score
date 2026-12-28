// 매매일지: 미국 종목은 종목명 바로 뒤에 티커(EW 등)를 작게 붙임. 화면이 그려진 뒤(DOM 변경 감지) 이름 글자를 찾아 붙이므로 그리는 코드는 안 건드림.
(function () {
  var MAP = {}, OLD = {}, SEEN = [], SEL = '.lr-n,.rc-nm,.my-cn,.my-tb td:first-child,.pn,.lr-nm', busy = false;
  var isKr = function (y) { return /^\d{6}(\.(KS|KQ))?$/.test(String(y || '')); };
  var norm = function (t) { return String(t || '').replace(/\s+/g, ' ').trim(); };
  var add = function (name, tk) { name = norm(name); tk = String(tk || '').trim().toUpperCase().replace(/\s+/g, '.'); if (name && tk && !isKr(tk) && tk.length <= 8) into[name] = tk; }, into = MAP;
  var fresh = function (i, o) { if (!o || SEEN[i] === o) return false; SEEN[i] = o; return true; };   // 장부·보유 기록은 통째로 바뀔 때만 다시 훑음(화면이 바뀔 때마다 수천 줄을 훑으면 느림)
  var rows = function (L) { (L || []).forEach(function (r) { if (r['시장'] === 'US') add(r['이름'], r['코드']); }); };   // 시트의 종목 행들
  var lines = function (L) { (L || []).forEach(function (x) { if (x && x.us && x.y) add(x.name, x.y); }); };            // 장부·보유·예정의 줄들
  // 화면에 나올 수 있는 미국 종목의 이름 → 티커를 모음: 내 체결 · 내 일지 후보 · 예정(이달 말 살 것·다음 후보, 2026-12-29에 더함 — 처음 나온 종목은 장부에 없어 티커가 빠졌음) · 장부 · 보유
  function collect() {
    try { if (typeof MY !== 'undefined') MY.forEach(function (t) { if (t.cur === 'USD') add(t.name, t.code); }); } catch (e) {}
    try { rows(MYREC && MYREC.api && MYREC.api.rows); } catch (e) {}
    try { if (fresh(2, PLAN)) { rows(PLAN.next); [PLAN.buys, PLAN.skipped, PLAN.sells, PLAN.watch].forEach(lines); } } catch (e) {}
    into = OLD;                                                                          // 장부에 있는 이름이 먼저(예전에도 나중에 훑은 장부가 덮어씀)
    try { var L = LED && LED.months; if (fresh(0, L)) Object.keys(L).forEach(function (k) { var m = L[k]; [m.buys, m.sells, m.cands, m.skipped].forEach(lines); }); } catch (e) {}
    try { var S = DATA && DATA.snapshots; if (fresh(1, S)) Object.keys(S).forEach(function (k) { lines(S[k]); }); } catch (e) {}
    into = MAP;
  }
  // 새로 그려진 이름마다 티커를 붙임(이름 → 빈칸 → 티커 → 바로 뒤에 '미국' 같은 요소가 오면 빈칸)
  function pass() {
    busy = false; collect(); try { if (window.hFillChips) window.hFillChips(); } catch (e) {}
    document.querySelectorAll(SEL).forEach(function (el) {
      if (el.getAttribute('data-tk')) return;
      var n = el.firstChild; if (!n) return;
      var nmEl = n.nodeType === 1 && n.classList && n.classList.contains('my-nm');          // 체결 카드: 이름이 <span class="my-nm"> 안에 있음(길면 …로 줄임)
      if (!nmEl && n.nodeType !== 3) return;
      var k = norm(nmEl ? n.textContent : n.nodeValue), tk = OLD[k] || MAP[k]; el.setAttribute('data-tk', '1'); if (!tk) return;
      var s = document.createElement('span'); s.className = 'tk'; s.textContent = tk;
      el.insertBefore(document.createTextNode(' '), n.nextSibling); el.insertBefore(s, n.nextSibling.nextSibling);
      if (s.nextSibling && s.nextSibling.nodeType === 1) el.insertBefore(document.createTextNode(' '), s.nextSibling);   // 'MA미국' → 'MA 미국'(2026-12-29)
    });
  }
  var st = document.createElement('style'); st.textContent = '.tk{font-size:11px;font-weight:600;color:var(--mut);letter-spacing:.2px;margin-left:1px}'; document.head.appendChild(st);
  new MutationObserver(function () { if (!busy) { busy = true; pass(); } }).observe(document.body, { childList: true, subtree: true });   // 그리기 전에(마이크로태스크) 바로 붙여서 줄이 흔들리지 않게
  setTimeout(pass, 500);
})();
