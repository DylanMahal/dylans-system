/* ================= GYM GESTURES =================
   Hold an exercise header to reorder exercises (drag the rows, Done saves). Swipe a set left to show Delete.
   The rest dock sits just above whatever bottom bar is showing. */
function restLift(){const d=$('restDock'),n=document.querySelector('.bnav');if(!d)return;const cs=n&&getComputedStyle(n);
  /* the bar's own CSS gap from the screen bottom plus its height: iOS home-screen apps report a short viewport, so never measure against that */
  const nb=cs&&cs.display!=='none'&&cs.position==='fixed'?(parseFloat(cs.bottom)||0)+n.offsetHeight:0;
  d.style.bottom=nb?Math.round(nb+10)+'px':'';document.body.classList.toggle('resting',d.classList.contains('on'));
  /* iOS draws the keyboard over the page without shrinking it, which hid the timer while typing a set: sit on top of the keyboard instead.
     offsetTop ignores the slide-in transform, so this is right mid-animation too */
  const vv=window.visualViewport;if(!vv||!typingInGym()||!d.classList.contains('on'))return;
  const over=d.offsetTop+d.offsetHeight-(vv.offsetTop+vv.height-8);if(over>0)d.style.bottom=Math.round((parseFloat(getComputedStyle(d).bottom)||0)+over)+'px'}
addEventListener('resize',()=>restLift());
if(window.visualViewport)['resize','scroll'].forEach(k=>visualViewport.addEventListener(k,()=>{if(restEnd)restLift()}));
['focusin','focusout'].forEach(k=>$('g-workout').addEventListener(k,()=>setTimeout(()=>{if(restEnd)restLift()},60)));

/* ---------- reorder ---------- */
function exReorder(){if(!ACTIVE||ACTIVE.ex.length<2){closeSheet();return}
  const order=ACTIVE.ex.map((_,i)=>i);
  const row=i=>{const e=exOf(ACTIVE.ex[i]);return `<div class="ro-i" data-ri="${i}">${thumb(e)}<b>${esc(e.n)}</b><span class="ro-h" aria-hidden="true">≡</span></div>`};
  openSheet('Reorder exercises',`<div class="dim" style="font-size:12.5px;margin-bottom:10px">Drag to move.</div><div class="ro-l" id="roL">${order.map(row).join('')}</div><div class="bigbtns" style="margin-top:12px"><span style="flex:1"></span><button class="btn p" type="button" id="roOk">Done</button></div>`);
  const L=$('roL');let drag=null;
  L.addEventListener('pointerdown',e=>{const it=e.target.closest('.ro-i');if(!it)return;e.preventDefault();const r=it.getBoundingClientRect();
    drag={it,y0:e.clientY,off:e.clientY-r.top,h:r.height};it.classList.add('drag');try{it.setPointerCapture(e.pointerId)}catch(_){}});
  L.addEventListener('pointermove',e=>{if(!drag)return;e.preventDefault();const {it}=drag;it.style.transform=`translateY(${e.clientY-drag.y0}px)`;
    const sibs=[...L.children].filter(x=>x!==it);let before=null;for(const s of sibs){const r=s.getBoundingClientRect();if(e.clientY<r.top+r.height/2){before=s;break}}
    const ref=before||null;if(it.nextSibling!==ref&&!(ref===null&&it===L.lastElementChild)){const r0=it.getBoundingClientRect().top;L.insertBefore(it,ref);const r1=it.getBoundingClientRect().top;drag.y0+=r1-r0;it.style.transform=`translateY(${e.clientY-drag.y0}px)`}});
  const end=()=>{if(!drag)return;drag.it.classList.remove('drag');drag.it.style.transform='';drag=null};
  L.addEventListener('pointerup',end);L.addEventListener('pointercancel',end);
  $('roOk').onclick=()=>{const idx=[...L.children].map(x=>+x.dataset.ri);closeSheet();if(idx.some((v,i)=>v!==i))mut(()=>{ACTIVE.ex=idx.map(i=>ACTIVE.ex[i])})}}

/* hold an exercise header for half a second to open the reorder list */
(()=>{const W=$('g-workout');if(!W)return;let t=null,sx=0,sy=0,fired=false;
  W.addEventListener('pointerdown',e=>{const h=e.target.closest('.exhead');if(!h||!ACTIVE)return;fired=false;sx=e.clientX;sy=e.clientY;clearTimeout(t);
    t=setTimeout(()=>{fired=true;try{navigator.vibrate&&navigator.vibrate(15)}catch(_){}exReorder()},450)});
  W.addEventListener('pointermove',e=>{if(t&&Math.hypot(e.clientX-sx,e.clientY-sy)>8){clearTimeout(t);t=null}});
  ['pointerup','pointercancel'].forEach(k=>W.addEventListener(k,()=>{clearTimeout(t);t=null}));
  W.addEventListener('click',e=>{if(fired&&e.target.closest('.exhead')){e.stopPropagation();e.preventDefault();fired=false}},true);
  W.addEventListener('contextmenu',e=>{if(e.target.closest('.exhead'))e.preventDefault()})})();

/* ---------- swipe a set left to delete ---------- */
(()=>{const W=$('g-workout');if(!W)return;const OPEN=-84;let s=null;
  const shut=except=>W.querySelectorAll('.srow.swo').forEach(r=>{if(r!==except){r.classList.remove('swo');r.style.transform=''}});
  W.addEventListener('touchstart',e=>{if(e.target.closest('.swdel')){s=null;return}const r=e.target.closest('.srow');if(!r||!ACTIVE){shut();return}const p=e.touches[0];
    s={r,x:p.clientX,y:p.clientY,base:r.classList.contains('swo')?OPEN:0,dx:0,lock:null};shut(r)},{passive:true});
  W.addEventListener('touchmove',e=>{if(!s)return;const p=e.touches[0],dx=p.clientX-s.x,dy=p.clientY-s.y;
    if(s.lock==null&&Math.hypot(dx,dy)>8)s.lock=Math.abs(dx)>Math.abs(dy)*1.2?'x':'y';if(s.lock!=='x')return;
    e.preventDefault();s.dx=dx;const v=Math.max(OPEN-30,Math.min(0,s.base+dx));s.r.style.transition='none';s.r.style.transform=`translateX(${v}px)`;s.r.classList.add('swg')},{passive:false});
  W.addEventListener('touchend',()=>{if(!s)return;const {r}=s;r.style.transition='';r.classList.remove('swg');
    if(s.lock==='x'){const v=s.base+s.dx;if(v<OPEN/2){r.classList.add('swo');r.style.transform=`translateX(${OPEN}px)`}else{r.classList.remove('swo');r.style.transform=''}}s=null});
  /* Delete acts on touch-down: waiting for the click let a field's blur re-render the list first, which slid the row shut
     and dropped the tap on the set's tick. The tap that follows is swallowed so it can't land on the row that moves up. */
  let eat=0;
  W.addEventListener('pointerdown',e=>{const b=e.target.closest('.swdel[data-swdel]');if(!b||!b.parentNode.querySelector('.srow.swo'))return;
    e.preventDefault();e.stopPropagation();eat=Date.now()+700;s=null;const [xi,si]=SXY(b.dataset.swdel);try{navigator.vibrate&&navigator.vibrate(10)}catch(_){}mut(()=>ACTIVE.ex[xi].sets.splice(si,1))},true);
  document.addEventListener('click',e=>{if(Date.now()<eat){e.stopPropagation();e.preventDefault();eat=0}},true);
  W.addEventListener('click',e=>{const b=e.target.closest('.swdel[data-swdel]');if(b){e.stopPropagation();e.preventDefault();const [xi,si]=SXY(b.dataset.swdel);mut(()=>ACTIVE.ex[xi].sets.splice(si,1));return}
    const r=e.target.closest('.srow.swo');if(r){e.stopPropagation();e.preventDefault();shut()}},true)})();
