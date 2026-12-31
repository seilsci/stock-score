// ===== 공통 화면 코드(tools/pages/common.js) — 화면 있는 저장소 모두 같은 파일. 고치는 곳은 household-ledger 하나(tools/dev/common_sync.py --apply가 page_ver.py와 같이 복사) =====
// 같은 역할 코드는 여기에만 두고 페이지에 따로 베끼지 않음(2026-12-20 사용자 "가능한걸 묶어서 build.py에 올리는 작업을 해줘", 2026-12-22 "공통 함수로 묶는 작업을 다른 저장소에 있는 코드들에 전체적으로 적용").
// 구역(//@이름)으로 나뉨. 페이지는 <head> 맨 앞에 쓰는 구역만 적음: <script>/*@common err,try,ver … */ … /*@common-end*/</script>
//  → 그 안을 page_ver.py(손으로 고치는 쪽: 주식 세 쪽·순위컷·커밋 기록·디코더)나 build.py(가계부·할 일·항공권)가 이 파일 내용으로 채움(줄 전체가 주석인 줄은 뺌). 안 쓰는 구역·빠진 구역은 그때 알려 줌.
// 페이지마다 다른 것(무엇이 '쓰는 중'인지, 창 닫기, 저장 줄, 알림, 자료 주소·캐시)은 페이지가 넘겨줌. 고친 뒤 시험: tools/test/pages_common.js(여덟 쪽)

//@err 화면 오류 상자: 화면 코드가 고장 났거나 이 사이트의 js 파일을 못 받았을 때만 맨 위에 원인을 보여 줌(새 페이지엔 꼭, CLAUDE.md). 스스로 처리하는 파일(onerror가 있는 script)과 바깥 파일(통계)은 뺌
/* 화면 오류 상자: 화면 코드가 고장 났거나 화면 파일을 못 받았을 때만 맨 위에 원인을 보여 줌 */window.addEventListener("error",function(ev){var g=ev.target,f=g&&g.tagName==="SCRIPT"&&!g.onerror&&g.src.indexOf(location.origin+"/")===0?g.src.split("?")[0].split("/").pop():"",m=f||String(ev.message||"");if(!m||m==="Script error.")return;var t=f?"화면 파일을 못 받았어요: "+f:"화면 오류: "+m+(ev.lineno?" (줄 "+ev.lineno+")":"");function show(){if(document.getElementById("scrErr"))return;var d=document.createElement("div");d.id="scrErr";d.style.cssText="position:relative;z-index:99999;font:13px/1.5 sans-serif;padding:10px 14px;margin:8px;border-radius:10px;background:#fde8e8;color:#b42318;word-break:break-all";d.appendChild(document.createTextNode(t));d.appendChild(document.createElement("br"));d.appendChild(document.createTextNode((f?"새로고침해 보고, 그래도 같으면 ":"")+"이 글을 캡처해서 보내 주세요."));document.body.insertBefore(d,document.body.firstChild);}if(document.body)show();else document.addEventListener("DOMContentLoaded",show);},true);

//@try 다시 시도: job(i)를 부르고(i = 몇 번째, 1부터) 실패하면(연결 끊김·배포 중·오류 응답) 1.5초 뒤 다시, 모두 max번(기본 3)까지. stop(e)가 참이면 바로 그만(없는 파일처럼 다시 해도 같은 것). 끝내 실패하면 마지막 까닭을 던짐
function pgTry(job,max,stop){var i=0;function one(){i++;return job(i).catch(function(e){if(i>=(max||3)||stop&&stop(e))throw e;return new Promise(function(z){setTimeout(z,1500);}).then(one);});}return one();}

//@post 서버 부르기(웹 앱 doPost): 연결 끊김·배포 중·HTTP 오류·못 읽는 응답이면 다시 시도(pgTry). once면 한 번만(쓰기는 다시 보내면 두 번 적힐 수 있음). 서버가 거절한 것(키 틀림 등)은 다시 안 함
// onText(t) = 응답 글을 받은 때(가계부 처음 열기의 시간·크기 재기). ka = 첫 시도만 keepalive(누르고 바로 화면을 닫아도 요청은 서버에 감 — 두 번 와도 결과가 같은 쓰기에만). 돌려주는 것 = {ok, v|err}
function pgPost(u,k,fn,args,once,onText,ka){var n=0;return pgTry(function(i){n=i;
  return fetch(u,{method:'POST',body:JSON.stringify({k:k,fn:fn,args:args||[]}),keepalive:!!ka&&i===1}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text();})
    .then(function(s){if(onText)onText(s);try{return JSON.parse(s);}catch(e){throw new Error('응답을 못 읽음: '+s.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,60));}});
  },once?1:3).catch(function(e){throw new Error(String(e&&e.message||e)+(n>1?' ('+n+'번 시도)':''));});}

//@pill 오른쪽 위 띠('↻ 최신 확인 중', '최신 자료를 못 받음 · 눌러서 다시', 2026-12-18): 글이 비면 지움. click = 눌렀을 때 할 일(true면 새로고침)
function pgPill(t,click){var e=document.getElementById('pg-pill');if(!t){if(e)e.remove();return;}
  if(!e){document.body.insertAdjacentHTML('beforeend','<div id="pg-pill" style="position:fixed;top:8px;right:8px;z-index:50;font:12px sans-serif;padding:6px 10px;border-radius:14px;background:rgba(40,40,40,.82);color:#fff"></div>');e=document.getElementById('pg-pill');}
  e.textContent=t;e.style.cursor=click?'pointer':'';e.onclick=click===true?function(){location.reload();}:click||null;}

//@ver 자동 새로고침(2026-12-18~19 사용자 "눌러서 새로고침 안나오게 그냥 새로고침", "1분이면 의미없어요 바로 해줘요"):
// pgSoon(busy, go) = 쓰는 중(busy()가 참: 창·입력 칸이 열려 있거나 저장 중)이면 1.5초마다 보다가 끝나자마자 go, 아니면 바로. 한 번에 하나만.
function pgTyping(){var a=document.activeElement;return !!(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));}   // 칸에 적는 중(쪽마다의 busy에 넣음)
function pgSoon(busy,go){if(pgSoon.w)return;var t=function(){if(busy&&busy())return;clearInterval(pgSoon.w);go();};pgSoon.w=setInterval(t,1500);t();}
// pgFresh = 캐시를 건너뛰고 이 페이지와 같은 사이트의 js·css를 새로 받은 뒤 새로고침(폰이 복원한 옛 탭·브라우저 캐시)
function pgFresh(){var u=[location.href];document.querySelectorAll('script[src],link[rel=stylesheet]').forEach(function(e){var s=e.src||e.href;if(s&&s.indexOf(location.origin)===0)u.push(s);});
  Promise.all(u.map(function(x){return fetch(x,{cache:'reload'}).catch(function(){});})).then(function(){location.reload();});}
// pgVer(o) = 새 판 확인(2026-12-14): 옆의 판 파일(o.file, 기본 version.txt)이 이 파일의 판(o.ver, build.py·page_ver.py가 넣음)과 다르면 pgSoon(o.busy, pgFresh).
// 같은 판으로는 한 번만(sessionStorage o.key, 무한 새로고침 없음), 30초 안 반복 확인은 건너뜀(pgVer.t = 마지막 확인, 0으로 두면 바로 다시). o.before = 새로고침하기로 정했을 때 먼저 할 일
function pgVer(o){if(location.protocol==='file:'||!/^[0-9a-f]{8}$/.test(o.ver)||Date.now()-(pgVer.t||0)<30000)return;pgVer.t=Date.now();
  fetch((o.file||'version.txt')+'?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.text():'';}).then(function(t){t=String(t||'').trim();
    if(!/^[0-9a-f]{8}$/.test(t)||t===o.ver)return;
    try{if(sessionStorage.getItem(o.key)===t)return;sessionStorage.setItem(o.key,t);}catch(e){return;}
    if(o.before)o.before();pgSoon(o.busy,pgFresh);}).catch(function(){});}

//@fit 글자 줄여 맞추기: e가 넘치면 지금 크기에서 step씩 줄여 min까지(기기 글꼴마다 폭이 달라 실제로 재어 봄). 정한 크기를 돌려줌
// over() = 넘치는지(기본: 제 칸보다 넓음), each(f) = 줄일 때마다 같이 할 일(간격 좁히기 등). 처음 크기로 되돌리는 것(style.fontSize='')은 부르는 쪽이
function pgFit(e,step,min,over,each){var f=parseFloat(getComputedStyle(e).fontSize);while(f>min&&(over?over():e.scrollWidth>e.clientWidth)){f-=step;e.style.fontSize=f+'px';if(each)each(f);}return f;}

//@top 맨 위 줄(.top = 제목 h1 + 오른쪽 .r)이 겹치면(글자를 키운 폰) 단추가 아랫줄로 내려가게 표시(.wr) — 안 겹치면 원래 모양 그대로. 그린 뒤와 창 크기가 바뀔 때 부름(2026-12-29 Duet: 폭만 보고 정하면 글자를 안 키운 폰의 모양까지 바뀜)
function pgTop(){var t=document.querySelector('.top'),r=t&&t.querySelector('.r');if(!r)return;t.classList.remove('wr');if(r.firstElementChild.getBoundingClientRect().left<t.querySelector('h1').getBoundingClientRect().right)t.classList.add('wr');}

//@wide 폭이 바뀔 때만 다시 그리기(2026-12-30 사용자 "이 창은 아직 깜박여", "이 경우도 다 찾아서 고쳐줘"): 폰은 주소창이 나타나거나 숨을 때마다 높이만 바뀌는데, 그때마다 그래프를 새로 그려 깜박였음. 폭에 맞춰 그리는 것은 resize를 바로 듣지 말고 이것으로
function pgWide(fn){var w=innerWidth;addEventListener('resize',function(){if(innerWidth===w)return;w=innerWidth;fn();});}

//@num 숫자 글자: 천 단위 쉼표 = toLocaleString()과 같은 글자. toLocaleString은 처음 부를 때 언어 자료를 읽어 느림(2026-12-23 폰 속도로 잼: 첫 번 44 → 1ms, 2만 번 980 → 31ms). 빼기 기호·단위는 쪽마다 붙임
function pgNum(n){n=+n;return Number.isInteger(n)?String(n).replace(/\B(?=(\d{3})+(?!\d))/g,','):n.toLocaleString()}

//@esc 태그 막기: 시트·사용자가 적은 글을 화면(HTML)에 넣을 때마다. 따옴표 둘도 막아 속성 안에 넣어도 됨(보이는 글자는 그대로). 빈 값(null)을 빈 글로 볼지는 쪽마다 자기 esc에서
function pgEsc(s){return String(s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}

//@tap 요소 찾기와 누르기 잇기(2026-12-26, 가계부·매매일지가 같은 코드를 따로 두던 것): $(id) = id로 요소 하나, onTap(el, sel, fn) = el 안에서 sel에 맞는 것마다 누르면 fn(그것, 누름)
function $(id){return document.getElementById(id);}
function onTap(el,sel,fn){el.querySelectorAll(sel).forEach(function(b){b.onclick=function(ev){fn(b,ev);};});}

//@amt 금액 입력(2026-12-22 사용자 "코드 실수를 줄이고 같은 작업 같은 결과"): 글자에서 숫자를 읽는 규칙 한 벌 — 서버 amt_·needAmt_(apps-common)와 같음.
// pgAmt('1,234원') = 1234, 숫자가 하나도 없으면 NaN(글자만 적은 것을 0이나 '지우기'로 저장하지 않게). 문자·표에서 뽑은 숫자나 날짜가 섞인 칸에는 쓰지 않음
function pgAmt(v){return /\d/.test(v)?Number(String(v).replace(/[^\d.-]/g,'')):NaN;}
// pgAsk(묻는 말, 지금 값, go) = 숫자 하나 묻기: 취소면 그만, 비우면 go(null), 숫자가 아니면 알리고 그만, 아니면 go(숫자)
function pgAsk(q,cur,go){var v=prompt(q,cur===undefined||cur===null?'':cur);if(v===null)return;if(!v.trim()){go(null);return;}var n=pgAmt(v);if(isFinite(n))go(n);else SAVE.say('숫자로 적어 주세요.');}

//@save 추가·저장 공통(2026-12-20 사용자 "저장 누를때 부터는 공통함수를 만들어서 그걸 사용하게"): 모든 추가·저장·지우기 버튼은 이것만 부름.
// j = {close:false면 창을 닫지 않음(창 없는 입력·따로 띄운 창), show = 화면 값을 먼저 바꾸고 그 부분 그리기, 그 밖 = 페이지 저장 줄(SAVE.queue)에 넘길 일}
// 페이지는 window.SAVE = {begin, close, queue, say}를 정함(꼭 window.에 — 할 일 화면 코드는 함수 안이라 var면 여기서 안 보임, 2026-12-20). say = 알림 글(pgAsk도 씀)
// 순서: ① 되돌릴 상태 떠 두기(SAVE.begin) ② 창을 바로 닫기 ③ 화면 값 먼저 ④ 시트 저장은 뒤에서 — 끝나면 서버가 돌려준 값·줄만 반영(목록 다시 받기·전체 다시 그리기 없음), 실패하면 되돌리고 알림
function saveNow(j){if(SAVE.begin)SAVE.begin();if(j.close!==false&&SAVE.close)SAVE.close();if(j.show)j.show();SAVE.queue(j);}
// pgRest(go) = 저장 줄이 빌 때마다 부름: 3초 조용하면 go()를 한 번(그 전에 화면을 떠나면 바로 go(1)). 뒤에서 저장본을 새로 만들어 다음에 열 때 시트를 기다리거나 옛 자료로 떴다가 새로고침하지 않게(2026-12-23)
function pgRest(go){clearTimeout(pgRest.t);pgRest.go=go;pgRest.t=setTimeout(function(){pgRest.t=0;go();},3000);}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='hidden'&&pgRest.t){clearTimeout(pgRest.t);pgRest.t=0;pgRest.go(1);}});

//@ns 뉴스킨 구매내역 목록(2026-12-29 사용자 "뉴스킨도 검색에 나와야해"): 가계부 뉴스킨 탭과 할 일 검색이 같이 씀. 두 쪽은 같은 주소라 기기에 둔 것(hh_ns)도 하나
// pgNsList(ask, draw) = 목록 {d: {v 지문, rows 줄들} 아직 없으면 null, err 못 받은 까닭, n 저장을 시작하고 끝낼 때마다 +1}. 줄 = [날짜, 제품, 수량, 가격, 정가, 메모, 시트 행](시트 차례). ask(지문, ok, fail) = 그 쪽의 서버 부르기, draw() = 바뀌면 다시 그리기
// .load(now) = 시트와 지문만 견주어 다르면 새로 받음: 10초 안에 물었으면 그만(now면 바로), 받는 사이에 저장이 끼었으면 그 답은 옛것이라 버림(저장의 답이 새 목록을 줌). .set(답) = 서버가 준 목록으로 바꾸고 기기에도 둠(못 두면 옛것을 남기지 않음)
function pgNsList(ask,draw){var at=0,L={d:null,err:'',n:0};try{L.d=JSON.parse(localStorage.getItem('hh_ns')||'null');}catch(e){}
  L.set=function(r){L.d={v:r.v,rows:r.rows};L.err='';try{localStorage.setItem('hh_ns',JSON.stringify(L.d));}catch(e){try{localStorage.removeItem('hh_ns');}catch(z){}}draw();};
  L.load=function(now){if(!now&&Date.now()-at<1e4)return;at=Date.now();var n=L.n;
    ask(L.d?L.d.v:'',function(r){if(n!==L.n)return;if(!r.same)L.set(r);else if(L.err){L.err='';draw();}},function(e){at=0;if(n!==L.n)return;L.err=String(e&&e.message||e);draw();});};
  return L;}
function pgNsKey(s){return String(s).normalize('NFKC').toLowerCase().replace(/(\d)\s*[도°]/g,'$1').replace(/엠플|앱플/g,'앰플').replace(/\s/g,'');}   // 이름 찾기용 글: 띄어쓰기는 안 보고, 180도·180°, 앰플·엠플·앱플은 같은 말로

//@find 검색 창(2026-12-29 사용자 "가계부도 검색과 새로고침 똑같이 만들어줘"): 할 일과 가계부의 🔍가 같이 씀. 두 쪽은 같은 주소라 기기에 받아 둔 거래 목록(IndexedDB 'tdsx')도 하나. 쓰는 구역: num, esc, ns
// pgFind(o) = 검색 창: .open() · .hide() · .on() 떠 있나 · .draw() 떠 있으면 다시 그림 · .sync() 거래 목록을 시트와 맞춤 · .q 찾는 글 · .ns 뉴스킨을 보일 줄 수 · .shown 지금 보이는 거래들
// o = {hint 칸의 안내, empty 아직 안 적었을 때의 글, parts(ws) = 거래 앞에 보일 결과들의 HTML, pick(id) = 결과를 눌렀을 때, load() = 열 때 따로 받을 것, call(함수, 인수) = 서버 부르기(Promise), v() = 서버의 거래 묶음 지문들(모르면 null → 물어봄), put(지문들) = 새로 안 지문을 적어 둠}
var PGDB=null;
function pgDb(){if(PGDB)return PGDB;PGDB=new Promise(function(res,rej){try{var q=indexedDB.open('tdsx',1);q.onupgradeneeded=function(){q.result.createObjectStore('c');};q.onsuccess=function(){res(q.result);};q.onerror=function(){rej(q.error);};q.onblocked=function(){rej(new Error('blocked'));};}catch(e){rej(e);}});return PGDB;}   // 기기 저장소(IndexedDB) 열기
function pgDbGet(keys){return pgDb().then(function(db){return new Promise(function(res,rej){var t=db.transaction('c','readonly'),st=t.objectStore('c'),out={};keys.forEach(function(k){var r=st.get(k);r.onsuccess=function(){if(r.result!==undefined)out[k]=r.result;};});t.oncomplete=function(){res(out);};t.onerror=function(){rej(t.error);};});});}   // 기기 저장소에서 읽기 → {열쇠: 값}
function pgDbPut(put,del){return pgDb().then(function(db){return new Promise(function(res,rej){var t=db.transaction('c','readwrite'),st=t.objectStore('c');Object.keys(put).forEach(function(k){st.put(put[k],k);});(del||[]).forEach(function(k){st.delete(k);});t.oncomplete=function(){res();};t.onerror=function(){rej(t.error);};});});}   // 기기 저장소에 넣고(put) 지우기(del)
function pgWords(q){return String(q||'').toLowerCase().split(/\s+/).filter(function(x){return x;});}   // 찾을 말을 띄어쓰기로 나눔(모두 들어 있어야 찾음)
function pgHit(ws,parts){var h=parts.join(' ').toLowerCase();return ws.every(function(w){return h.indexOf(w)>=0;});}   // 찾을 말이 모두 들어 있는지
function pgMark(s,ws){s=pgEsc(s==null?'':s);ws.forEach(function(w){var e=pgEsc(w).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');if(e)s=s.replace(new RegExp('('+e+')','ig'),'<mark>$1</mark>');});return s;}   // 찾은 말에 노란 표시
function pgItem(id,tt,sub,rt,rb,ng){return '<div class="si" data-sq="'+id+'"><div class="l"><div class="tt">'+tt+'</div>'+(sub?'<small>'+sub+'</small>':'')+'</div><div class="rt">'+(rb!=null?'<b'+(ng?' class="ng"':'')+'>'+rb+'</b>':'')+(rt||'')+'</div></div>';}   // 검색 결과 한 줄(rb = 굵은 오른쪽 글, ng = 빨간 글)
function pgGroup(title,L){return L.length?'<div class="sg">'+title+' '+L.length+'</div>'+L.join(''):'';}   // 갈래 하나(없으면 빈 글)
function pgSay(title,t){return '<div class="sg">'+title+'</div><div class="em">'+t+'</div>';}   // 아직 못 찾은 갈래의 알림
function pgHead(title,n,m,more){return '<div class="sg">'+title+' '+pgNum(n)+'건'+(n>m?' (최근 '+m+'건)':'')+more+'</div>';}   // 많을 수 있는 갈래의 이름 줄: 건수(다 안 보이면 보이는 수) · 덧붙일 글
function pgMore(id,on,t){return on?'<a class="more" data-sq="'+id+'">'+t+'</a>':'';}   // 더 보기 단추
function pgWon(v){return pgNum(Math.round(+v||0));}   // 원 단위 글
// 뉴스킨 구매내역 K(pgNsList): 이름은 뉴스킨 탭의 찾기와 같게(띄어쓰기·180도·엠플), 날짜·값·메모와 '뉴스킨'이라는 말로도 찾음. 최근부터 max줄
function pgFindNs(ws,K,max){if(!K.d)return pgSay('뉴스킨 구매',K.err?'못 찾았어요: '+pgEsc(K.err):'불러오는 중…');
  var L=K.d.rows.filter(function(r){var k=pgNsKey(r[1]);return ws.every(function(w){return k.indexOf(pgNsKey(w))>=0||pgHit([w],['뉴스킨',r[0],r[3],pgWon(r[3]),r[4],pgWon(r[4]),r[5]]);});}).sort(function(a,b){return a[0]<b[0]?1:a[0]>b[0]?-1:b[6]-a[6];}),S=L.slice(0,max);
  return !L.length?'':pgHead('뉴스킨 구매',L.length,S.length,' · 합계 '+pgWon(L.reduce(function(a,r){return a+(+r[3]||0);},0)))+S.map(function(r){return pgItem('ns:'+r[6],pgMark(r[1],ws)+(r[2]>1?' ×'+r[2]:''),[r[4]?'정가 '+pgWon(r[4]):'',r[5]].filter(Boolean).map(function(x){return pgMark(x,ws);}).join(' · '),pgEsc(r[0]),pgWon(r[3]));}).join('')+pgMore('nsmore',L.length>S.length,'모두 보기');}
// 컴퓨터 부품(가계부 시트 '컴퓨터' 탭의 줄들): 종류·제품·산 날·값·누구 것·메모와 '컴퓨터 부품'이라는 말로 찾음. 최근 산 것부터
function pgFindPc(ws,rows){var of=function(r){return [r[1],r[4]?'지금 쓰는 부품':'',r[5],r[6]].filter(Boolean);};
  return pgGroup('컴퓨터 부품',rows.filter(function(r){return pgHit(ws,['컴퓨터 부품',r[0],r[2],r[3],pgWon(r[3])].concat(of(r)));}).sort(function(a,b){return a[0]<b[0]?1:a[0]>b[0]?-1:a[7]-b[7];}).map(function(r){
    return pgItem('pc:'+r[7],pgMark(r[2],ws),of(r).map(function(x){return pgMark(x,ws);}).join(' · '),pgEsc(r[0]),pgWon(r[3]));}));}
function pgTxAdd(t){return !t[11]?0:(t[1]==='지출'?-1:t[1]==='수입'?1:0)*(+t[3]||0);}   // 합계에 더할 금액: 확정한 수입 +, 지출 −
// 거래 목록(검색용): 거래 탭을 1000줄 묶음으로 기기에 둠. 'm' = {h:[묶음 지문…]}, 'c0'… = {h, rows}. 서버의 지문과 다른 묶음만 txChunks로 받음 → 검색은 기기 안에서 바로(서버를 안 부름)
// L = {rows 최신부터, hay 줄마다 찾을 글, full 다 받았나, lp 여는 중인 일, busy 받는 중, err 최신을 못 받은 까닭, load(), sync(force)}
function pgTxList(o){var C=null,M=null,again=0,run=null,more=null,L={rows:[],hay:[],full:false,lp:null,busy:false,err:''};
  // 받아 둔 묶음을 이어 검색할 글(소문자)까지 만들어 둠
  function build(){var R=[],i,j;for(i=0;i<C.length;i++){var c=C[i];if(c&&c.rows)for(j=0;j<c.rows.length;j++)R.push(c.rows[j]);}
    R.sort(function(a,b){return a[0]<b[0]?1:a[0]>b[0]?-1:b[10]-a[10];});   // 최신 날짜 먼저
    L.rows=R;L.hay=R.map(function(t){return (t[0]+' '+t[1]+' '+t[2]+' '+t[3]+' '+pgWon(t[3])+' '+t[4]+' '+t[5]+' '+t[6]+' '+t[7]+' '+t[12]).toLowerCase();});
    L.full=C.length>0;for(i=0;i<C.length;i++)if(!C[i])L.full=false;}
  // 지문 v와 다른 묶음만 받아 넣음. force = 기기 저장소를 못 써도(검색 중) 받음
  function step(v,force){var meta=M?Promise.resolve(M):pgDbGet(['m']).then(function(x){return x.m||{h:[]};},function(){return null;});
    return meta.then(function(m){if(m===null&&!force&&!C)return;
      M=m||M||{h:[]};var need=[],drop=[],old=Math.max(M.h.length,C?C.length:0);
      v.forEach(function(h,i){if((C?(C[i]&&C[i].h):M.h[i])!==h)need.push(i);});
      for(var i=v.length;i<old;i++)drop.push('c'+i);
      if(!need.length){if(drop.length){M={h:M.h.slice(0,v.length)};if(C){C.length=v.length;build();}pgDbPut({m:M},drop).catch(function(){});}return;}
      return o.call('txChunks',[need]).then(function(r){var put={},h=M.h.slice(0,r.v.length);
        need.forEach(function(i){if(i>=r.v.length)return;var c={h:r.v[i],rows:r.c[i]||[]};put['c'+i]=c;h[i]=r.v[i];if(C)C[i]=c;});
        for(var j=r.v.length;j<old;j++)drop.push('c'+j);
        M={h:h};put.m=M;o.put(r.v);if(C){C.length=r.v.length;build();}pgDbPut(put,drop).catch(function(){});
        if(r.v.some(function(x,k){return h[k]!==x;})&&again++<3)return step(r.v,force);});});}   // 받는 사이 또 바뀌면 다시
  // 시트와 맞추기. 받는 중에 또 부르면(그 사이 다른 저장이 끝남) 끝난 뒤 그때의 지문으로 한 번 더 — 그냥 돌아가면 뒤의 저장이 옛 값으로 남음(2026-12-29 Duet이 찾음)
  L.sync=function(force){if(L.lp)return L.lp;if(L.busy){more={v:o.v()};return run;}run=go(o.v(),force);return run;};
  function go(v,force){L.busy=true;again=0;more=null;
    var end=function(e){L.busy=false;L.err=e?String(e.message||e):'';if(!more)return;var m=more;o.draw();return go(m.v,force);};
    return (Array.isArray(v)?Promise.resolve(v):o.call('txChunks',[[]]).then(function(r){o.put(r.v);return r.v;})).then(function(v){return step(v,force||!!C);}).then(function(){return end();},function(e){return end(e||'?');});}
  // 검색을 처음 열 때: 기기에 받아 둔 묶음을 읽고(지문을 모르면 적어 둔 만큼), 바뀐 묶음은 받음
  L.load=function(){if(C)return Promise.resolve();if(L.lp)return L.lp;var v=o.v(),n=0;
    L.lp=(Array.isArray(v)?Promise.resolve(v):pgDbGet(['m']).then(function(x){return x.m?x.m.h:[];})).then(function(v){n=v.length;return pgDbGet(['m'].concat(v.map(function(x,i){return 'c'+i;})));})
      .then(function(x){M=x.m||M||{h:[]};C=[];C.length=n;for(var i=0;i<n;i++)if(x['c'+i])C[i]=x['c'+i];build();},function(){C=[];C.length=n;})
      .then(function(){L.lp=null;o.draw();return L.sync(true);}).then(o.draw,function(){L.lp=null;o.draw();});
    return L.lp;};
  L.ready=function(){return !!C;};
  return L;}
// 받아 둔 거래에서 바로 찾기(줄은 lim개까지, 합계는 모두)
function pgTxFind(L,ws,lim){var out=[],n=0,sum=0;L.hay.forEach(function(h,i){if(!ws.every(function(w){return h.indexOf(w)>=0;}))return;n++;sum+=pgTxAdd(L.rows[i]);if(out.length<lim)out.push(L.rows[i]);});return {n:n,rows:out,sum:sum};}
// 거래 갈래: X = 찾은 것 {n, rows, sum}('busy' 찾는 중, err 못 찾음), L = 거래 목록
function pgFindTx(ws,X,L){if(X==null||X==='busy')return pgSay('가계부 거래',L.lp?'기기에 받아 둔 거래 목록을 여는 중…':'거래 탭 전체에서 찾는 중…');
  if(X.err)return pgSay('가계부 거래','못 찾았어요: '+pgEsc(X.err));
  var sum=X.sum!=null?X.sum:X.rows.reduce(function(a,t){return a+pgTxAdd(t);},0);
  return pgHead('가계부 거래',X.n,X.rows.length,(X.n?' · 확정 합계 '+pgWon(sum):'')+(L.full&&L.busy?' · 최신으로 맞추는 중':L.full&&L.err?' · 최신을 못 받은 지난 목록이에요':''))+(L.full&&L.err&&!L.busy?pgMore('again',true,'↻ 다시 받기'):'')+
    (X.rows.length?X.rows.map(function(t,i){return pgItem('tx:'+i,pgMark(t[2],ws),pgEsc([t[1],t[4],t[5]].filter(Boolean).join(' · '))+(t[11]?'':' · <b>확정 안 함</b>')+(t[12]?'<br>'+pgMark(t[12],ws):''),pgEsc(t[0]),(t[1]==='지출'?'-':'')+pgWon(t[3]),t[1]==='지출');}).join(''):'<div class="em">거래 없음</div>')+
    pgMore('more',X.n>X.rows.length,'더 보기 (+500건)');}
var PGFCSS='<style>#sq{position:fixed;inset:0;z-index:8;background:var(--bg);overflow:auto;-webkit-overflow-scrolling:touch}#sq .sb{position:sticky;top:0;background:var(--bg);padding:10px 12px 8px;display:flex;gap:8px;z-index:2}#sq input{flex:1;font-size:16px;padding:10px 12px;border:1px solid var(--grid);border-radius:12px;background:var(--s);color:var(--t1);min-width:0}#sq .sb button{border:0;background:none;font-size:15px;font-weight:600;color:var(--t2);padding:0 6px}#sq .sr{padding:0 12px 40px}#sq .sg{font-size:12px;color:var(--t2);font-weight:600;margin:14px 4px 4px}#sq .si{background:var(--s);border-radius:12px;padding:10px 12px;margin:6px 0;display:flex;gap:10px;align-items:flex-start;cursor:pointer}#sq .si .l{flex:1;min-width:0}#sq .si .tt{font-size:15px;color:var(--t1);word-break:break-all}#sq .si small{display:block;font-size:12px;color:var(--t2);margin-top:2px;word-break:break-all}#sq .si .rt{text-align:right;font-size:12px;color:var(--t2);white-space:nowrap}#sq .si .rt b{display:block;font-size:14px;color:var(--t1)}#sq .si .rt b.ng{color:var(--neg)}#sq mark{background:#ffe58a;color:inherit;border-radius:3px}#sq .em{color:var(--t2);font-size:14px;padding:20px 4px;text-align:center}#sq .more{display:block;text-align:center;font-size:13px;color:var(--t2);padding:8px}</style>';
function pgFind(o){var S={q:'',ns:30,shown:[]},w=null,tx=null,asked='',tm=0,seq=0,lim=200,L=pgTxList({v:o.v,put:o.put,call:o.call,draw:function(){S.draw();}});
  function paint(){var r=$('sq_r'),ws=pgWords(S.q),X=L.full?pgTxFind(L,ws,lim):tx;S.shown=X&&X.rows||[];r.innerHTML=ws.length?o.parts(ws)+pgFindTx(ws,X,L):'<div class="em">'+o.empty+'</div>';}   // 결과 그리기: 그 쪽의 갈래들 → 거래
  // 서버에서 거래 찾기(기기에 목록이 없을 때)
  function ask(q){var key=q+'|'+lim,my;if(asked===key)return;asked=key;my=++seq;tx='busy';paint();o.call('txSearch',[q,lim]).then(function(r){if(my===seq){tx=r;S.draw();}},function(e){if(my===seq){tx={err:e.message};S.draw();}});}
  // 검색 칸에 칠 때마다(조금 기다렸다 찾음). 기기에 받아 둔 목록이 있으면 서버를 안 부름
  function type(q){S.q=q;lim=200;S.ns=30;clearTimeout(tm);if(L.full){tm=setTimeout(paint,60);return;}
    paint();if(pgWords(q).length)tm=setTimeout(function(){(L.lp||Promise.resolve()).then(function(){if(S.q!==q)return;if(L.full)paint();else ask(q);});},450);else{seq++;tx=null;asked='';}}
  // 창 안을 눌렀을 때
  function hit(e){var b=e.target.closest('[data-sq]');if(!b)return;e.stopPropagation();var v=b.dataset.sq;
    if(v==='x')S.hide();else if(v==='more'){lim+=500;if(L.full)paint();else{asked='';ask(S.q);}}else if(v==='nsmore'){S.ns=1e9;paint();}else if(v==='again'){S.sync();paint();}else o.pick(v);}
  function make(){w=document.createElement('div');w.id='sq';w.innerHTML=PGFCSS+'<div class="sb"><input id="sq_i" type="search" placeholder="'+o.hint+'" autocomplete="off"><button data-sq="x">닫기</button></div><div class="sr" id="sq_r"></div>';document.body.appendChild(w);$('sq_i').addEventListener('input',function(){type(this.value);});w.addEventListener('click',hit);}   // 창 만들기(처음 한 번)
  S.on=function(){return !!w&&w.style.display!=='none';};S.draw=function(){if(S.on())paint();};S.hide=function(){w.style.display='none';document.body.style.overflow='';};
  S.sync=function(){return L.sync().then(S.draw);};
  S.open=function(){if(!w)make();w.style.display='block';document.body.style.overflow='hidden';$('sq_i').value=S.q;if(L.ready())S.sync();else L.load();if(o.load)o.load();paint();setTimeout(function(){$('sq_i').focus();},50);};
  return S;}

//@chart 그래프 고르기(2026-12-23 사용자 "그래프 있는건 한 함수로 똑같이 반응했으면 좋겠는데"): 마우스에 반응하는 그래프를 새로 만들거나 고칠 때 이것을 부름.
// 이미 같은 모양으로 반응하던 것(주식점수 월봉·백테스트 꺾은선, 가계부 수입·지출 막대)과 순위컷은 사용자가 그대로 두라고 해서 제 코드를 씀.
// 마우스를 올리거나, 누르거나, 손가락으로 누르고 옆으로 밀면 가장 가까운 칸에 회색 세로 띠를 치고 그 칸의 값을 그래프 아래 상자에 보임.
// el = 그래프(svg 또는 canvas), 다시 그릴 때마다 부름(손잡이는 한 번만 붙음). 좌표는 svg면 viewBox 단위, canvas면 화면 픽셀.
// o = {n: 칸 수, x(i): i번 칸의 가운데, w: 칸 폭(없으면 칸 사이 간격), left·right·top·bottom: 그림 자리, html(i): 상자에 넣을 것,
//   box: 상자(없으면 그래프 바로 아래 div.cinfo를 만듦), hint: 고르기 전 글, at: 처음 고를 칸, key: 다시 그려도 같은 글이면 고른 칸을 그대로 둠,
//   leave: true면 마우스가 벗어날 때 띠만 지우고, 다른 곳이나 다른 그래프를 고르면 상자도 숨김(주식점수 월봉과 같게. 없으면 마지막 칸을 그대로 둠), skip(e): 참이면 고르지 않음(끌어서 기간을 옮기는 중),
//   open(i): 누르면 할 일(손가락은 첫 번째에 값만 보이고 같은 칸을 한 번 더 누르면)}
function pgChart(el,o){var q=el._pgc||pgChartNew(el),keep=q.o&&o.key!==undefined&&o.key===q.o.key?q.i:-1;
  q.o=o;q.box=o.box||(q.box&&q.box.isConnected?q.box:document.createElement('div'));
  if(!o.box&&!q.box.isConnected){q.box.className='cinfo';el.insertAdjacentElement('afterend',q.box);}
  if(!q.b.isConnected){if(q.cv)el.insertAdjacentElement('afterend',q.b);else el.insertBefore(q.b,el.firstChild);}
  if(keep<0||keep>=o.n)keep=o.at>=0&&o.at<o.n?o.at:-1;q.set(keep);pgChartOut();}
// 처음 부를 때 한 번만: 띠를 만들고 손잡이를 붙임. q = {el 그래프, cv canvas인지, b 띠, box 상자, o 지금 설정, i 고른 칸, go 이번에 누른 것으로 열지, set(i) 고르기(-1 = 풂, 페이지도 부름)}
function pgChartNew(el){var cv=el.tagName==='CANVAS',b=cv?document.createElement('div'):document.createElementNS('http://www.w3.org/2000/svg','rect'),q=el._pgc={el:el,cv:cv,b:b,i:-1,set:function(i){pgChartSet(q,i);}};
  el.style.cursor='pointer';el.style.touchAction='pan-y';el.style.webkitTapHighlightColor='transparent';b.setAttribute('class','pgband');
  b.style.cssText=(cv?'position:absolute;background:#808080;opacity:.16':'fill:#808080;fill-opacity:.16')+';pointer-events:none;display:none';
  var go=function(e){var i=pgChartAt(q,e);if(i>=0&&i!==q.i)q.set(i);};
  el.addEventListener('pointermove',go);
  el.addEventListener('pointerdown',function(e){var was=q.i;go(e);q.go=e.pointerType!=='touch'||was===q.i;});
  el.addEventListener('pointerleave',function(e){if(q.o.leave&&e.pointerType==='mouse'){b.style.display='none';q.i=-1;}});
  el.addEventListener('click',function(){if(q.o.open&&q.go&&q.i>=0)q.o.open(q.i);});return q;}
// 누른(올린) 자리에서 가장 가까운 칸(고르지 않을 때는 -1)
function pgChartAt(q,e){var p=q.o,r,x,k=0;if(!p.n||(p.skip&&p.skip(e)))return -1;
  if(q.cv)x=e.clientX-q.el.getBoundingClientRect().left;else{r=q.el.getScreenCTM();if(!r)return -1;x=(e.clientX-r.e)/r.a;}
  for(var i=1;i<p.n;i++)if(Math.abs(p.x(i)-x)<Math.abs(p.x(k)-x))k=i;return k;}
// i번 칸 고르기: 띠를 옮기고 상자에 값. -1이면 띠를 지우고 고르기 전 글로
function pgChartSet(q,i){var p=q.o;q.i=i;if(i<0){q.b.style.display='none';q.box.innerHTML=p.hint||'';if(p.leave)q.box.style.display='none';return;}
  if(p.leave)pgChartOpen(q);pgChartBand(q,i);q.box.innerHTML=p.html(i);}
// 상자를 하나만 열어 두는 그래프(leave): 다른 그래프에서 고른 것을 풀고 이 상자를 염
function pgChartOpen(q){var y=q.el.getBoundingClientRect().top;if(pgChart.on&&pgChart.on!==q)pgChart.on.set(-1);pgChart.on=q;q.box.style.display='block';
  y=q.el.getBoundingClientRect().top-y;if(y)scrollBy(0,y);}   // 위 그래프의 상자가 닫혀도 이 그래프가 손 밑에서 밀려나지 않게
// i번 칸에 회색 세로 띠(그림 자리 안에서)
function pgChartBand(q,i){var p=q.o,b=q.b,w=Math.min(p.right-p.left,Math.max(q.cv?1:8,p.w||(p.n>1?Math.abs(p.x(p.n-1)-p.x(0))/(p.n-1):0))),x=Math.max(p.left,Math.min(p.right-w,p.x(i)-w/2)),h=p.bottom-p.top;
  if(q.cv){b.style.left=q.el.offsetLeft+x+'px';b.style.top=q.el.offsetTop+p.top+'px';b.style.width=w+'px';b.style.height=h+'px';}
  else [['x',x],['y',p.top],['width',w],['height',h],['rx',2]].forEach(function(a){b.setAttribute(a[0],a[1]);});
  b.style.display='';}
// 열어 둔 그래프(leave) 밖을 마우스로 누르면 고른 것을 풂(문서에 한 번만 붙임)
function pgChartOut(){if(pgChart.out)return;pgChart.out=1;
  document.addEventListener('pointerdown',function(e){var c=pgChart.on,t=e.target,g=t.closest&&t.closest('svg');
    if(!c||e.pointerType==='touch'||t._pgc===c||c.box.contains(t)||(g&&g._pgc===c))return;c.set(-1);pgChart.on=null;});}
