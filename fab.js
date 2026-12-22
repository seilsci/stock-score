/* 오른쪽 아래 떠 있는 ▲(맨 위로) ▼(맨 아래로) 버튼 — 모든 화면 공통 */
(function(){
  var box=document.createElement('div'); box.id='fab-ud';
  box.innerHTML='<button type="button" aria-label="맨 위로" data-d="up">▲</button><button type="button" aria-label="맨 아래로" data-d="down">▼</button>';
  document.body.appendChild(box);
  var up=box.children[0], dn=box.children[1];
  function root(){ return document.documentElement; }
  var last='';
  function place(){                                                            // 먼저 모두 재고 그다음 고침(섞으면 그때마다 자리를 다시 잡음). 바뀐 것이 없으면 안 고침
    var nav=document.querySelector('.navtabs'), nh=nav?nav.offsetHeight:0, dock=document.getElementById('my-dock'), shown=dock && !dock.hidden && getComputedStyle(dock).display!=='none';
    var off=shown?dock.offsetHeight:0, hide=shown && !dock.classList.contains('c');      // 하단 고정 '내 보유 종목' 창 위로 올림. 그 창이 펼쳐져 있으면 숨김(접었을 때만 보임)
    var y=window.pageYOffset||0, max=root().scrollHeight-window.innerHeight, now=[nh,off,hide,y<40,y>max-40].join();
    if(now===last) return; last=now;
    if(nav) root().style.setProperty('--nav-h',nh+'px');
    box.style.display=hide?'none':'flex'; box.style.bottom=(14+off)+'px';
    up.classList.toggle('off',y<40); dn.classList.toggle('off',y>max-40);
  }
  box.addEventListener('click',function(e){ var d=e.target.getAttribute&&e.target.getAttribute('data-d'); if(!d) return;
    window.scrollTo({top:d==='up'?0:root().scrollHeight,behavior:'smooth'}); });
  window.addEventListener('scroll',place,{passive:true}); window.addEventListener('resize',place);
  window._fabPlace=place; setInterval(place,800); requestAnimationFrame(place);      // 첫 자리는 첫 그림 바로 앞에서(여기서 바로 재면 다른 코드가 고친 뒤 또 자리를 잡음)
})();
