/* ================= DAILY RULES BOX (Today, above the plan) =================
   today/dopa = {title, rules:[{id, t, hab}]} dopa/log = {d:{'YYYY-MM-DD':[ruleId]}}
   A rule marked as a streak is also a habit (id 'dp-<ruleId>'), so it shows on Streaks and in the Streak widget.
   No Edit button on Today: hold a rule to remove it; the rules doc can still be changed in kv. The defaults are generic and can come from sys/lex (dopa). */
let DOPA=null,DPLOG={d:{}},dopaLoaded=false;
const DOPA_DEF=()=>({title:LW('dopat','Daily rules'),rules:LX('dopa',[]).map((t,i)=>({id:'r'+i,t,hab:LX('dopah',[]).includes(i)}))});
async function dopaLoad(){if(dopaLoaded)return;const [a,b]=await Promise.all([load('today/dopa'),load('dopa/log')].map(p=>p.catch(()=>null)));DOPA=a&&a.rules?a:DOPA_DEF();DPLOG={d:{},...(b||{})};dopaLoaded=true}
watch('today/dopa',d=>{if(d&&d.rules){DOPA=d;if(cur==='today')renderDopa();if(cur==='streaks'&&habLoaded)renderHabits()}});
watch('dopa/log',d=>{if(d){DPLOG={d:{},...d};if(cur==='today')renderDopa()}});
/* their folder on Streaks is named after the box title */
const dpFold=()=>String((DOPA&&DOPA.title)||'').replace(/\s*protocol\s*$/i,'').trim().toLowerCase()||'daily rules';
const dpHid=r=>'dp-'+r.id;
const dpOn=(r,day=DAYK)=>r.hab&&typeof HLOG!=='undefined'&&HLOG.d&&HLOG.d[day]&&HLOG.d[day][dpHid(r)]?true:((DPLOG.d[day]||[]).includes(r.id));
async function dpHabSync(){if(typeof loadHabits==='function'&&typeof habLoaded!=='undefined'&&!habLoaded){try{await loadHabits()}catch(e){}}if(typeof HAB==='undefined')return;let ch=false;
  DOPA.rules.filter(r=>r.hab).forEach(r=>{const id=dpHid(r),h=HAB.list.find(x=>x.id===id);if(!h){HAB.list.push({id,n:r.t,ic:'⛔',col:'#ff2a6d',type:'daily',q:1,created:DAYK});ch=true}else if(h.n!==r.t){h.n=r.t;ch=true}});
  if(ch){hSave();if(typeof hWidget==='function')hWidget()}}
/* one-time tidy (today/dopa.v): takes a retired rule out of the box, its streak and the day plan. The word it looks for is kept
   as a hash because this code is public. The habit is archived and plan rows get the editor's reversible delete.
   Both docs are read straight from the server, so a failed load stops it instead of overwriting anything. */
const dpHash=w=>[...w].reduce((n,c)=>(Math.imul(n,33)^c.charCodeAt(0))>>>0,5381);
async function dpRetire(){if(!R||!ONLINE)return;const d=await KV.get('today/dopa'),doc=d&&d.rules?d:DOPA_DEF();if(doc.v>=2||!doc.rules.length)return;
  const hd=await KV.get('habits/list');if(!habLoaded)await loadHabits();if(hd&&pend['habits/list']==null&&!busy['habits/list'])HAB={list:[],...clone(hd)};
  const key=LX('dpw',175209476),has=s=>norm(s).split(/[^a-z]+/).some(w=>w&&dpHash(w)===key),lim=s=>has(s)&&/\brestrict|^\W*(no|avoid|limit)\b/.test(norm(s));
  let out=doc.rules.filter(x=>lim(x.t));if(!out.length){const m=doc.rules.filter(x=>has(x.t));if(m.length===1)out=m}
  const ids=new Set(out.map(dpHid)),habs=HAB.list.filter(h=>!h.arch&&(ids.has(h.id)||lim(h.n)));
  const rows=['weekday','weekend'].flatMap(k=>[...((M.plans||{})[k]||[]).flatMap(b=>b.items),...Object.values((M.extra||{})[k]||{}).flat()]).filter(i=>i.key&&lim(i.item));
  DOPA={...doc,rules:doc.rules.filter(x=>!out.includes(x)),v:2};save('today/dopa',DOPA,true);
  if(habs.length){habs.forEach(h=>h.arch=true);hSave();hWidget()}
  rows.forEach(i=>patch(i.key,{_del:true}));renderDopa()}
let dpSynced=false;
async function renderDopa(){const el=$('todayDopa');if(!el)return;if(!dopaLoaded){await dopaLoad()}if(!dpSynced&&typeof booted!=='undefined'&&booted){dpSynced=true;dpRetire().then(dpHabSync).catch(e=>nxErr(e,'rules habits'))}
  const R=DOPA.rules||[];const n=R.filter(r=>dpOn(r)).length;
  const pc=R.length?Math.round(n/R.length*100):0;
  const stk=r=>{try{const h=typeof HAB!=='undefined'&&HAB.list.find(x=>x.id===dpHid(r));return h&&typeof hStreak==='function'?hStreak(h).n:0}catch(e){return 0}};
  el.innerHTML=`<div class="dp${R.length&&n===R.length?' all':''}"><div class="dp-h"><b>${esc(DOPA.title||'Daily rules')}</b><span class="dp-ct num">${n}/${R.length}</span></div>
    ${R.length?`<div class="dp-bar"><i style="width:${pc}%"></i></div>`:''}
    <div class="dp-l">${R.map(r=>{const s=r.hab?stk(r):0;return `<button type="button" class="dp-r${dpOn(r)?' on':''}" data-dpr="${esc(r.id)}"><i></i><span>${esc(r.t)}</span>${s?`<small class="num">🔥 ${s}</small>`:''}</button>`}).join('')||'<div class="dim" style="font-size:12.5px">No rules yet</div>'}</div>${dpVid()?`<button type="button" class="btn p dp-vid" id="dpVid">${FI.play}<span>${esc(DOPA.vid.t||'Play my video')}</span></button>`:''}</div>`}
/* one tap from Today to a video picked for a hard moment. Which one, and what the button says, live in kv only */
const dpVid=()=>{const v=DOPA&&DOPA.vid&&DOPA.vid.v;return /^[\w-]{11}$/.test(v||'')?v:''};
function dpPlay(){const v=dpVid();if(!v)return;try{if(ytPlaying())ytToggle()}catch(e){}
  openSheet(DOPA.vid.t||'Play my video',`<div class="dp-fr"><iframe src="https://www.youtube.com/embed/${v}?autoplay=1&playsinline=1&rel=0" title="Video" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><a class="btn dp-yt" href="https://www.youtube.com/watch?v=${v}" target="_blank" rel="noopener">Open in YouTube</a>`)}
document.addEventListener('click',async e=>{
  if(e.target.closest('#dpVid')){dpPlay();return}
  const r=e.target.closest('#todayDopa [data-dpr]');
  if(r){const rule=DOPA.rules.find(x=>x.id===r.dataset.dpr);if(!rule)return;const on=!dpOn(rule);
    const L=new Set(DPLOG.d[DAYK]||[]);on?L.add(rule.id):L.delete(rule.id);DPLOG.d[DAYK]=[...L];save('dopa/log',DPLOG);
    if(rule.hab){await dpHabSync();if(typeof HLOG!=='undefined'){const d=HLOG.d[DAYK]=HLOG.d[DAYK]||{};if(on)d[dpHid(rule)]=1;else delete d[dpHid(rule)];hSaveLog();if(typeof hWidget==='function')hWidget()}}
    if(on){const b=r.getBoundingClientRect();if(typeof burst==='function')burst(b.left+20,b.top+b.height/2,18,true)}renderDopa();return}
  if(e.target.closest('#dpEd')){const rows=()=>DR.map((x,i)=>`<div class="dp-er"><input class="inp" data-dpt="${i}" value="${esc(x.t)}" placeholder="Rule"><label class="dp-sk"><input type="checkbox" data-dph="${i}"${x.hab?' checked':''}> streak</label><button type="button" class="iconbtn" data-dpx="${i}" aria-label="Remove">✕</button></div>`).join('');
    const DR=clone(DOPA.rules);
    const draw=()=>{$('dpRows').innerHTML=rows()};
    openSheet('Daily rules',`<label class="fl">Title<input class="inp" id="dpTi" value="${esc(DOPA.title||'')}"></label><div id="dpRows" class="dp-ers"></div><button type="button" class="btn" id="dpAdd" style="margin-top:8px">+ Add rule</button><div class="bigbtns" style="margin-top:12px"><span style="flex:1"></span><button class="btn p" type="button" id="dpOk">Save</button></div>`);draw();
    const sb=$('sheetBody');const read=()=>{sb.querySelectorAll('[data-dpt]').forEach(x=>DR[+x.dataset.dpt].t=x.value.trim());sb.querySelectorAll('[data-dph]').forEach(x=>DR[+x.dataset.dph].hab=x.checked)};
    sb.onclick=ev=>{const x=ev.target.closest('[data-dpx]');if(x){read();DR.splice(+x.dataset.dpx,1);draw();return}
      if(ev.target.closest('#dpAdd')){read();DR.push({id:'r'+rid(),t:'',hab:false});draw();const ins=sb.querySelectorAll('[data-dpt]');ins[ins.length-1].focus();return}
      if(ev.target.closest('#dpOk')){read();DOPA={...DOPA,title:$('dpTi').value.trim()||'Daily rules',rules:DR.filter(x=>x.t)};save('today/dopa',DOPA);closeSheet();dpHabSync().then(renderDopa)}}}});
/* hold a rule to remove it. Its streak habit is archived, not deleted, so the history stays */
let dpHold=null,dpHeld=0;
document.addEventListener('pointerdown',e=>{const b=e.target.closest('#todayDopa [data-dpr]');clearTimeout(dpHold);if(!b||e.button)return;const id=b.dataset.dpr,x=e.clientX,y=e.clientY;
  const off=()=>{clearTimeout(dpHold);['pointerup','pointercancel'].forEach(t=>removeEventListener(t,off));removeEventListener('pointermove',mv)},mv=m=>{if(Math.hypot(m.clientX-x,m.clientY-y)>10)off()};
  ['pointerup','pointercancel'].forEach(t=>addEventListener(t,off));addEventListener('pointermove',mv);
  dpHold=setTimeout(()=>{dpHeld=1;dpAsk(id)},550)});
/* the click that ends the hold must not tick the rule or close the sheet */
document.addEventListener('pointerdown',()=>{dpHeld=0},true);
document.addEventListener('click',e=>{if(dpHeld){dpHeld=0;e.stopPropagation();e.preventDefault()}},true);
document.addEventListener('contextmenu',e=>{if(e.target.closest('#todayDopa [data-dpr]'))e.preventDefault()});
function dpAsk(id){const r=DOPA.rules.find(x=>x.id===id);if(!r)return;
  openSheet('Remove rule?',`<p>${esc(r.t)}</p><div class="bigbtns" style="margin-top:12px"><span style="flex:1"></span><button class="btn p" type="button" id="dpRm">Remove</button></div>`);
  $('dpRm').onclick=async()=>{DOPA={...DOPA,rules:DOPA.rules.filter(x=>x.id!==id)};save('today/dopa',DOPA);closeSheet();renderDopa();
    if(r.hab){await dpHabSync();const h=typeof HAB!=='undefined'&&HAB.list.find(x=>x.id===dpHid(r));if(h){h.arch=true;hSave();if(typeof hWidget==='function')hWidget()}}}}
