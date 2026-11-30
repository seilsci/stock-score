// 매매일지: 미국 종목은 종목명 바로 뒤에 티커(EW 등)를 작게 붙임. 화면이 그려진 뒤(DOM 변경 감지) 이름 글자를 찾아 붙이므로 그리는 코드는 안 건드림.
(function () {
  var MAP = {}, SEL = '.lr-n,.rc-nm,.my-cn,.my-tb td:first-child,.pn,.lr-nm', busy = false;
  var isKr = function (y) { return /^\d{6}(\.(KS|KQ))?$/.test(String(y || '')); };
  var norm = function (t) { return String(t || '').replace(/\s+/g, ' ').trim(); };
  var add = function (name, tk) { name = norm(name); tk = String(tk || '').trim().toUpperCase().replace(/\s+/g, '.'); if (name && tk && !isKr(tk) && tk.length <= 8) MAP[name] = tk; };
  function collect() {
    try { if (typeof MY !== 'undefined') MY.forEach(function (t) { if (t.cur === 'USD') add(t.name, t.code); }); } catch (e) {}
    try { var rows = MYREC && MYREC.api && MYREC.api.rows; (rows || []).forEach(function (r) { if (r['시장'] === 'US') add(r['이름'], r['코드']); }); } catch (e) {}
    try { var L = LED && LED.months; if (L) Object.keys(L).forEach(function (k) { var m = L[k]; ['buys', 'sells', 'cands', 'skipped'].forEach(function (f) { (m[f] || []).forEach(function (x) { if (x && x.us && x.y) add(x.name, x.y); }); }); }); } catch (e) {}
    try { var S = DATA && DATA.snapshots; if (S) Object.keys(S).forEach(function (k) { (S[k] || []).forEach(function (x) { if (x && x.us && x.y) add(x.name, x.y); }); }); } catch (e) {}
  }
  function pass() {
    busy = false; collect(); try { if (window.hFillChips) window.hFillChips(); } catch (e) {}
    document.querySelectorAll(SEL).forEach(function (el) {
      if (el.getAttribute('data-tk')) return;
      var n = el.firstChild; if (!n) return;
      var nmEl = n.nodeType === 1 && n.classList && n.classList.contains('my-nm');          // 체결 카드: 이름이 <span class="my-nm"> 안에 있음(길면 …로 줄임)
      if (!nmEl && n.nodeType !== 3) return;
      var tk = MAP[norm(nmEl ? n.textContent : n.nodeValue)]; el.setAttribute('data-tk', '1'); if (!tk) return;
      var s = document.createElement('span'); s.className = 'tk'; s.textContent = tk;
      el.insertBefore(document.createTextNode(' '), n.nextSibling); el.insertBefore(s, n.nextSibling.nextSibling);
    });
  }
  var st = document.createElement('style'); st.textContent = '.tk{font-size:11px;font-weight:600;color:var(--mut);letter-spacing:.2px;margin-left:1px}'; document.head.appendChild(st);
  new MutationObserver(function () { if (!busy) { busy = true; pass(); } }).observe(document.body, { childList: true, subtree: true });   // 그리기 전에(마이크로태스크) 바로 붙여서 줄이 흔들리지 않게
  setTimeout(pass, 500);
})();
