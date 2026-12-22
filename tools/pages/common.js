// ===== 공통 화면 코드(tools/pages/common.js) — 화면 있는 저장소 모두 같은 파일. 고치는 곳은 household-ledger 하나(tools/dev/common_sync.py --apply가 page_ver.py와 같이 복사) =====
// 같은 역할 코드는 여기에만 두고 페이지에 따로 베끼지 않음(2026-12-20 사용자 "가능한걸 묶어서 build.py에 올리는 작업을 해줘", 2026-12-22 "공통 함수로 묶는 작업을 다른 저장소에 있는 코드들에 전체적으로 적용").
// 구역(//@이름)으로 나뉨. 페이지는 <head> 맨 앞에 쓰는 구역만 적음: <script>/*@common err,try,ver … */ … /*@common-end*/</script>
//  → 그 안을 page_ver.py(손으로 고치는 쪽: 주식 세 쪽·순위컷·커밋 기록·디코더)나 build.py(가계부·할 일·항공권)가 이 파일 내용으로 채움(줄 전체가 주석인 줄은 뺌). 안 쓰는 구역·빠진 구역은 그때 알려 줌.
// 페이지마다 다른 것(무엇이 '쓰는 중'인지, 창 닫기, 저장 줄, 알림, 자료 주소·캐시)은 페이지가 넘겨줌. 고친 뒤 시험: pages_common.js(손으로 고치는 다섯 쪽)·pages_speed.js(가계부·할 일)·flight_page.js(항공권)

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

//@num 숫자 글자: 천 단위 쉼표 = toLocaleString()과 같은 글자. toLocaleString은 처음 부를 때 언어 자료를 읽어 느림(2026-12-23 폰 속도로 잼: 첫 번 44 → 1ms, 2만 번 980 → 31ms). 빼기 기호·단위는 쪽마다 붙임
function pgNum(n){n=+n;return Number.isInteger(n)?String(n).replace(/\B(?=(\d{3})+(?!\d))/g,','):n.toLocaleString()}

//@esc 태그 막기: 시트·사용자가 적은 글을 화면(HTML)에 넣을 때마다. 따옴표 둘도 막아 속성 안에 넣어도 됨(보이는 글자는 그대로). 빈 값(null)을 빈 글로 볼지는 쪽마다 자기 esc에서
function pgEsc(s){return String(s).replace(/[&<>"']/g,function(c){return '&#'+c.charCodeAt(0)+';';});}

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
