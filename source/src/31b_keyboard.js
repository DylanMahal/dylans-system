/* ================= ON-SCREEN KEYBOARD =================
   iOS draws the keyboard over the page without shrinking it, so anything fixed to the bottom (the sheet) sat behind it, field and all.
   While it is up, the sheet and the other pop-ups fit into the space above it, and the field being typed in is scrolled into view.
   <html class="kb"> and --vvh (the visible height) are there for the CSS. */
const KBVV=window.visualViewport;let kbOn=false,kbT=0;
const kbField=()=>{const a=document.activeElement;return a&&(a.isContentEditable||a.tagName==='TEXTAREA'||(a.tagName==='INPUT'&&!/^(checkbox|radio|range|button|submit|file|color)$/.test(a.type)))?a:null};
/* how much of the screen is covered. measured against the sheet's own box: a home-screen app on iOS reports a short innerHeight.
   offsetTop ignores the slide-in transform, so this is right mid-animation too */
function kbCover(){const sh=$('sheet');return Math.round(sh.offsetTop+sh.offsetHeight+(parseFloat(getComputedStyle(sh).bottom)||0)-KBVV.offsetTop-KBVV.height)}
function kbFit(show){if(!KBVV||KBVV.scale>1.05)return;
  const a=kbField(),sh=$('sheet'),cover=a?kbCover():0,on=cover>40,was=kbOn,R=document.documentElement;kbOn=on;
  R.classList.toggle('kb',on);R.style.setProperty('--vvh',Math.round(KBVV.height)+'px');R.style.setProperty('--kbh',(on?cover:0)+'px');
  /* only while it is open: a closed sheet left raised would peek out once the keyboard goes */
  const up=on&&sh.classList.contains('on');sh.style.bottom=up?cover+'px':'';sh.style.maxHeight=up?Math.round(KBVV.height-36)+'px':'';
  ['modal','pal','drawer'].forEach(i=>{const e=$(i);if(e){e.style.bottom=on?cover+'px':'';e.style.top=on&&KBVV.offsetTop>0?Math.round(KBVV.offsetTop)+'px':''}});
  if(on&&show)kbShow(a);if(was&&!on)vvFix()}
function kbShow(a){const r=a.getBoundingClientRect(),box=a.closest('#sheetBody,.modal .mb,#drawer');
  if(box){const b=box.getBoundingClientRect(),top=b.top+34,end=b.bottom-16;if(r.height>end-top)return;
    if(r.bottom>end)box.scrollTop+=r.bottom-end;else if(r.top<top)box.scrollTop-=top-r.top;return}
  /* a field in the page itself: only when iOS has left it covered. tall text boxes are left alone, iOS follows the cursor in those */
  if(!a.closest('main')||r.height>KBVV.height/2)return;const dock=$('restDock'),top=KBVV.offsetTop+70,end=KBVV.offsetTop+KBVV.height-24-(dock&&dock.classList.contains('on')?dock.offsetHeight+8:0);
  if(r.bottom>end)scrollBy(0,r.bottom-end);else if(r.top<KBVV.offsetTop)scrollBy(0,r.top-top)}
if(KBVV){KBVV.addEventListener('resize',()=>{kbFit(true);if($('sheet').classList.contains('on'))vvFix()});/* the keyboard can finish closing well after the field lost focus */
  KBVV.addEventListener('scroll',()=>kbFit(false));/* never scrolls anything here: it would fight the finger */
  ['focusin','focusout'].forEach(k=>document.addEventListener(k,()=>{clearTimeout(kbT);kbT=setTimeout(()=>{kbFit(true);kbT=setTimeout(()=>kbFit(true),340)},60)}))}
