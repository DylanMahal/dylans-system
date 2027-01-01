/* ================= STREAKS (Streaks-app style habits) =================
   docs: habits/list {list:[habit]} habits/log {d:{'YYYY-MM-DD':{habitId:count}}}
   habit: {id,n,ic,col,type:'daily'|'week'|'days'|'neg',per(times/week),days:[0-6],q(target per day),unit,remind:'HH:MM',created,arch} */
const HCOLS=['#ff2a6d','#05d9e8','#9b5cff','#57f5a8','#ffb000','#ff6b3d','#4da3ff','#e6e6e6'];
const HICONS='💪 🏋️ 🏃 🚶 🧘 💧 🥗 🍎 💊 🧴 🦷 🛏️ 📖 ✍️ 💻 🧠 🎯 🧹 🐈 ☀️ 🌙 🚿 🧊 📵 🚭 🍺 🍬 ☕ 🎧 🙏 💸 📞 🪥 ✂️ 👔 🔥 ⭐ ✅'.split(' ');
let HAB={list:[]},HLOG={d:{}},habLoaded=false,HSEL=null;
/* sessions from the gym logger count for the Gym / Cardio habits, even on days the plan has no such item */
let HWL=[],HWOc={src:null,n:-1,m:{}};
function hWoDay(d){const src=(typeof gymLoaded!=='undefined'&&gymLoaded)?WORKOUTS:HWL;if(HWOc.src!==src||HWOc.n!==src.length){const m={};src.forEach(w=>{if(!w||!w.date)return;let c=false;try{c=isCardioW(w)}catch(e){}const o=m[w.date]=m[w.date]||{l:0,c:0};c?o.c++:o.l++});HWOc={src,n:src.length,m}}return HWOc.m[d]}
const hWoN=(h,d)=>{const g=h.id==='mg:gym'||/^gym\b/i.test(h.n||''),c=!g&&(h.id==='mg:cardio'||/^cardio\b/i.test(h.n||''));if(!g&&!c)return 0;const o=hWoDay(d);return o?(g?o.l:o.c):0};
let HSLP={};async function loadHabits(){if(habLoaded){renderHabits();return}const [l,g,dd,sl,mdl,mlg,gw]=await Promise.all([load('habits/list'),load('habits/log'),listDocs('days/d-'),sleepDocs().catch(()=>[]),load('meds/list').catch(()=>null),listDocs('meds/log-').catch(()=>[]),listDocs('gym/w-').catch(()=>[]),loadExDb(),dopaLoad().catch(()=>0)]);HWL=(gw||[]).map(r=>r.data).filter(w=>w&&w.date);hMedIdx(mdl,mlg);(sl||[]).forEach(r=>{if(r.data&&r.data.asleep)HSLP[r.path.slice(8)]=+r.data.asleep});(dd||[]).forEach(r=>{if(r.data&&r.data.names)DNAMES[r.path.slice(7)]=r.data.names;if(r.data&&M.plans&&M.plans[r.data.plan])DPLAN[r.path.slice(7)]=r.data.plan});HAB={list:[],...(l||{})};HLOG={d:{},...(g||{})};habLoaded=true;renderHabits()}
watch('habits/list',d=>{if(d){HAB={list:[],...d};if(cur==='streaks')renderHabits();if(cur==='week')renderTargets(true)}});
watch('habits/log',d=>{if(d){HLOG={d:{},...d};if(cur==='streaks'&&!hHold)renderHabits()}});
const hSave=()=>save('habits/list',HAB),hSaveLog=()=>{save('habits/log',HLOG);hWidget()};
/* habits linked to Today: every plan item except tasks/work/sleep/meals etc. Ticks live in the Today day docs (days/d-*), so ticking here or in Today is the same tick */
const HL_SKIP=new Set(['Task','Work','Sleep','Meal','Break','Leisure','Social','Research','Plan','Study']);
const HL_META={Habit:['✅','#57f5a8','habits'],Training:['🏋️','#ff2a6d','training'],Mindset:['🎯','#ffb000','mindset'],Circadian:['☀️','#ffb000','circadian']};Object.assign(HL_META,LX('hl',{}));
/* mindset streaks = these Today items only, whatever their plan type */
const HL_MIND=/chess|leet ?code|deep ?work/i;
let DNAMES={},dnLoaded=false;
/* today uses the plan that is picked on Today; past days the one saved with them */
let DPLAN={};const hlKind=d=>d===DAYK?planKind:DPLAN[d]||planFor(d);
const hlItems=(d,name)=>{if(!M.plans)return [];const dow=DOW[new Date(d+'T12:00').getDay()];return (M.plans[hlKind(d)]||[]).flatMap(b=>b.items).filter(i=>i.item.trim()===name&&(!i.days||i.days.has(dow))&&protoOk(i,d)&&!(typeof stackOff==='function'&&stackOff(i)))};
function hLinked(){if(!M.plans)return [];const hide=new Set(HAB.hide||[]);const map=new Map();
  for(const kind of ['weekday','weekend'])(M.plans[kind]||[]).forEach(b=>b.items.forEach(i=>{if(!i.item)return;const n=i.item.trim();const mind=HL_MIND.test(n);if(!mind&&(HL_SKIP.has(i.type)||i.type==='Mindset'))return;const id='tl:'+n.toLowerCase();if(map.has(id))return;const m=mind?HL_META.Mindset:HL_META[i.type]||['⭐','#e6e6e6',(i.type||'other').toLowerCase()];
    map.set(id,{id,n,ic:m[0],col:m[1],grp:m[2],type:'daily',link:n,names:[n],created:hFirstDay()})}));
  /* combined habits: several Today items counted as one streak (config lives in habits/list .combo) */
  (HAB.combo||[]).forEach(c=>{const mem=(c.names||[]).map(n=>map.get('tl:'+String(n).trim().toLowerCase())).filter(Boolean);if(!mem.length)return;mem.forEach(x=>map.delete(x.id));const f=mem[0];map.set('cb:'+c.id,{id:'cb:'+c.id,n:c.n||f.n,ic:c.ic||f.ic,col:c.col||f.col,grp:f.grp,type:'daily',names:mem.map(x=>x.n),once:!!c.once,every:!!c.every,combo:c.id,created:hFirstDay()})});
  /* built-in merges: every deep work block is one streak (any one ticked counts); every gym session is one weekly streak (as many a week as the target on Plan) */
  [{id:'deepwork',n:'Deep work',re:/deep ?work/i},{id:'cardio',n:'Cardio',re:/^(\w+ )?cardio\b/i},{id:'gym',n:'Gym',re:/\bgym\b/i,grp:'training',per:gymGoal()}].forEach(g=>{const mem=[...map.values()].filter(h=>!h.combo&&g.re.test(h.n)&&(!g.grp||h.grp===g.grp));if(!mem.length)return;mem.forEach(x=>map.delete(x.id));const f=mem[0];
    map.set('mg:'+g.id,{id:'mg:'+g.id,n:g.n,ic:f.ic,col:f.col,grp:f.grp,type:g.per?'week':'daily',per:g.per,names:mem.flatMap(x=>x.names),once:true,every:!!g.per,created:hFirstDay()})});
  /* the same habit from the weekday and weekend plans (or a combo of the same name) is one streak */
  const byN=new Map();for(const h of [...map.values()]){const k=norm(hName(h));const f=byN.get(k);if(!f){byN.set(k,h);continue}f.names=[...new Set([...f.names,...h.names])];f.once=f.once||h.once;f.every=f.every||h.every;map.delete(h.id)}
  return hFold([...map.values()]).filter(h=>!hide.has(h.id))}
/* which folder a day-plan streak sits in: the one picked in its panel (habits/list .fold), else its Stack category when
   there is a folder of that name, else its plan type */
const hCatL=c=>String(c||'').split(' / ')[0].trim().toLowerCase();
const hFolders=L=>{const m=new Map();L.forEach(h=>{if(h.grp&&!m.has(h.grp))m.set(h.grp,{ic:h.ic,col:h.col})});Object.values(HL_META).forEach(([ic,col,g])=>{if(g)m.set(g,{ic,col})});return m};
function hFold(L){const F=hFolders(L),low=new Map([...F.keys()].map(g=>[g.toLowerCase(),g])),cats=new Map((M.stack||[]).map(s=>[norm(s.name),s.cat]));
  L.forEach(h=>{const cat=h.names.map(n=>cats.get(norm(n))).find(Boolean),g=(HAB.fold&&HAB.fold[h.id])||low.get(hCatL(cat));if(!g||g===h.grp)return;
    const f=F.get(g);h.grp=g;if(f){h.ic=f.ic;h.col=f.col}else{const c=STACK_CATS.find(x=>hCatL(x)===g);if(c)h.col=STC[c]}});return L}
/* the folder a habit sits in: the one picked for it, else the daily rules (41) share one of their own */
const hRule=h=>String(h.id).startsWith('dp-'),hGr=h=>h.grp||(hRule(h)?dpFold():'');
const hName=h=>(HAB.ren&&HAB.ren[h.id])||hDisp(h.n);
const hDisp=n=>String(n).replace(/\s*[\(\[][^\)\]]*[\)\]]/g,'').replace(/\s{2,}/g,' ').trim()||String(n);
function hFirstDay(){const k=Object.keys(DNAMES).sort()[0];return k||DAYK}
function hTodayTicked(name){return visibleItems().filter(i=>i.item.trim()===name&&DAY.ticks[i.tk])}
const hItemsFor=(d,h)=>h.names.flatMap(n=>hlItems(d,n));
/* a day's saved names match a habit even after the plan item is renamed between a name and its bracketed alias, e.g. "A (B)" -> "B" */
const _hk=new Map();function hKeys(x){x=String(x);let k=_hk.get(x);if(!k){const al=[];(x.match(/[\(\[]([^\)\]]*)[\)\]]/g)||[]).forEach(m=>{const a=norm(m.slice(1,-1));if(a.length>=3&&!/\d/.test(a))al.push(a)});k={b:norm(x.replace(/\s*[\(\[][^\)\]]*[\)\]]/g,'').replace(/\s+/g,' ')),al};_hk.set(x,k)}return k}
const hNm=(names,x)=>{x=String(x).trim();if(names.includes(x))return true;const a=hKeys(x);return names.some(n=>{const b=hKeys(n);return !!a.b&&(a.b===b.b||b.al.includes(a.b))||!!b.b&&a.al.includes(b.b)})};
/* doses logged in the meds tracker count for the matching plan habit on that day */
let HMED={};function hMedIdx(ml,rows){HMED={};const nm={};((ml&&ml.meds)||[]).forEach(m=>nm[m.id]=norm(m.name||'').replace(/[^a-z0-9]/g,''));(rows||[]).forEach(r=>((r.data&&r.data.doses)||[]).forEach(z=>{const b=nm[z.med];const d=z.day||String(z.at||'').slice(0,10);if(b&&b.length>=3&&d)(HMED[d]=HMED[d]||new Set()).add(b)}))}
const hMedHit=(h,d)=>{const S=HMED[d];if(!S||!h.names)return false;return h.names.some(n=>{const a=norm(n).replace(/[^a-z0-9]/g,'');return a.length>=3&&[...S].some(b=>a===b||a.includes(b)||b.includes(a))})};
const hIsSleep=h=>!h.names&&/^sleep$/i.test(String(h.n).trim());
const hMan=(h,d)=>(((HLOG.d[d]||{})[h.id])||0)+(hIsSleep(h)&&HSLP[d]>=420?1:0);
const hCnt=(h,d)=>{if(h.names){let c=hMan(h,d)+hWoN(h,d);if(d===DAYK&&M.plans)c+=hSlots(visibleItems().filter(i=>h.names.includes(i.item.trim())&&DAY.ticks[i.tk]));else{c+=hSlots((DNAMES[d]||[]).filter(x=>hNm(h.names,x)).map(x=>({item:x})));if(!c&&hMedHit(h,d))c=1}return c}return hMan(h,d)};
/* paired items (same thing at two times) count once, not once per slot */
const hSlots=its=>{const seen=new Set();return its.filter(i=>{if(!isLinked(i))return true;const k=lnId(i);return !seen.has(k)&&!!seen.add(k)}).length};
const hTarget=(h,d)=>h.names?(h.once?1:Math.max(1,hSlots(hItemsFor(d||DAYK,h)))):Math.max(1,+h.q||1);
const hDone=(h,d)=>h.type==='neg'?hCnt(h,d)===0:hCnt(h,d)>=hTarget(h,d);
/* a day counts when the habit was planned, or when it was done anyway (ticked on a rest day, a session logged off-plan) */
const hDue=(h,d)=>{if(h.names)return !!h.every||hItemsFor(d,h).length>0||hCnt(h,d)>0;const dow=new Date(d+'T12:00').getDay();return h.type==='days'?(h.days||[]).includes(dow)||hMan(h,d)>0:true};
const hAdd=(d,n)=>{const x=new Date(d+'T12:00');x.setDate(x.getDate()+n);return ymd(x)};
const hWeekStart=d=>{const x=new Date(d+'T12:00');const k=(x.getDay()+6)%7;x.setDate(x.getDate()-k);return ymd(x)};
function hWeekCount(h,d){const s=hWeekStart(d);let n=0;for(let i=0;i<7;i++){const k=hAdd(s,i);if(k>DAYK)break;if(hCnt(h,k)>=hTarget(h))n++}return n}
const hWeekOk=(h,w)=>hWeekCount(h,w)>=(+h.per||3);
/* streak: days (or weeks for x-per-week habits) in a row; today doesn't break it until it's over */
function hStreak(h){const start=h.created||'2000-01-01';
  if(h.type==='week'){const ok=w=>hWeekOk(h,w);let n=0,w=hWeekStart(DAYK);if(ok(w))n++;w=hAdd(w,-7);while(w>=hWeekStart(start)&&ok(w)){n++;w=hAdd(w,-7)}return {n,unit:'wk'}}
  let n=0,d=DAYK;if(!hDone(h,d)||!hDue(h,d))d=hAdd(d,-1);
  for(let i=0;i<2000&&d>=start;i++){if(!hDue(h,d)){d=hAdd(d,-1);continue}if(hDone(h,d)){n++;d=hAdd(d,-1)}else break}return {n,unit:'day'}}
function hBest(h){const start=h.created||DAYK;let best=0,cur=0;
  if(h.type==='week'){const now=hWeekStart(DAYK);for(let w=hWeekStart(start);w<=now;w=hAdd(w,7)){if(hWeekOk(h,w))best=Math.max(best,++cur);else if(w!==now)cur=0}return Math.max(best,hStreak(h).n)}
  for(let d=start;d<=DAYK;d=hAdd(d,1)){if(!hDue(h,d))continue;if(hDone(h,d)){cur++;best=Math.max(best,cur)}else if(d!==DAYK)cur=0}return Math.max(best,hStreak(h).n)}
function hRate(h,days=30){let due=0,ok=0;for(let i=0;i<days;i++){const d=hAdd(DAYK,-i);if(d<(h.created||'0'))break;if(!hDue(h,d))continue;if(i===0&&!hDone(h,d))continue;due++;if(hDone(h,d))ok++}return due?Math.round(ok/due*100):0}
const hAll=()=>HAB.list.filter(h=>!h.arch).concat(hLinked());
const hGet=id=>HAB.list.find(z=>z.id===id)||hLinked().find(z=>z.id===id);
const hLive=h=>{for(let i=0;i<7;i++)if(hItemsFor(hAdd(DAYK,i),h).length)return true;return false};
const hSum=A=>{const due=A.filter(h=>hDue(h,DAYK)),done=due.filter(h=>hDone(h,DAYK)).length,best=Math.max(0,...A.map(h=>hStreak(h).n));
  return {n:due.length,done,best,rate:A.length?Math.round(A.reduce((a,h)=>a+hRate(h,30),0)/A.length):0,sub:A.length?`${done}/${due.length} today ${best} best current streak`:'build streaks that stick'}};
const hGrpN=L=>{const due=L.filter(h=>hDue(h,DAYK)),ok=due.filter(h=>hDone(h,DAYK)).length;return `${ok}/${due.length}${due.length&&ok===due.length?' ✓':''}`};
function renderHabits(){if(!habLoaded){loadHabits();return}const el=$('habBody');const L=HAB.list.filter(h=>!h.arch);const LK=hLinked().filter(hLive);const ALL=L.concat(LK);
  const {done,n:nDue,best,rate,sub}=hSum(ALL);$('habSub').textContent=sub;
  const grps=[];LK.forEach(h=>{let g=grps.find(x=>x.n===h.grp);if(!g)grps.push(g={n:h.grp,col:h.col,L:[]});g.L.push(h)});L.forEach(h=>{const n=hGr(h);let g=n&&grps.find(x=>x.n===n);if(!g&&n&&hRule(h))grps.unshift(g={n,col:h.col,L:[]});if(g)g.L.push(h)});
  const gh=grps.map(g=>{const open=(HAB.open||[]).includes(g.n);
    return `<div class="hk-grp${open?' open':''}"><button type="button" class="hk-gh" data-hg="${esc(g.n)}"><i style="background:${g.col}"></i><span>${esc(dn(g.n))}</span><em class="num">${hGrpN(g.L)}</em><b>${open?'▾':'▸'}</b></button>${open?`<div class="hk-list">${g.L.sort((a,b)=>hDue(b,DAYK)-hDue(a,DAYK)).map(hTile).join('')}</div>`:''}</div>`}).join('');
  el.innerHTML=`<div class="hk-hero"><div class="hk-stats num"><div><b>${done}<small>/${nDue}</small></b><span>today</span></div><div><b>${best}</b><span>best streak</span></div><div><b>${rate}<small>%</small></b><span>last 30 days</span></div></div>
      <div class="hk-yr" id="hkYr">${hHeat(null,52)}</div><div class="hk-leg"><span>Less</span>${[.12,.35,.6,.85,1].map(o=>`<i style="opacity:${o}"></i>`).join('')}<span>More</span></div></div>
    <div class="hk-list">${L.filter(h=>!grps.some(g=>g.n===hGr(h))).map(hTile).join('')}</div>
    <button type="button" class="hk-new" id="hNew">＋ New habit</button>
    ${gh}
    ${ALL.length?``:''}`;
  const y=$('hkYr');if(y)y.scrollLeft=y.scrollWidth;
  hBind()}
function hTile(h){const c=hCnt(h,DAYK),t=hTarget(h),due=hDue(h,DAYK),ok=hDone(h,DAYK);const st=hStreak(h);const col=h.col||HCOLS[0];
  return `<div class="hk${ok?' ok':''}${due?'':' off'}${h.type==='neg'?' neg':''}" data-h="${h.id}" style="--hc:${col}">
    <div class="hk-top"><span class="hk-ic">${esc(h.ic||'⭐')}</span><span class="hk-t"><b>${esc(dn(hName(h)))}</b><small class="num">${st.n?`🔥 ${st.n} ${st.unit}${st.n>1?'s':''}`:h.type==='week'?`${hWeekCount(h,DAYK)}/${h.per||3} this week`:due?'start today':'rest day'}${t>1&&h.type!=='neg'?` ${c}/${t}`:''}</small></span>
    <button type="button" class="hk-chk" data-hc="${h.id}" aria-pressed="${ok}" aria-label="${ok?'Undo':'Complete'} ${esc(hName(h))}">${ok?'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>':t>1&&h.type!=='neg'?`<span class="num">${c}</span>`:''}</button></div></div>`}
/* after a tick: draw that habit again, its folder's count and the figures at the top. The rest of the page stays as it is */
function hRedraw(h){const el=$('habBody'),t=el&&[...el.querySelectorAll('[data-h]')].find(x=>x.dataset.h===h.id);if(cur!=='streaks'||!t)return renderHabits();
  t.outerHTML=hTile(hGet(h.id)||h);const L=HAB.list.filter(x=>!x.arch),LK=hLinked().filter(hLive),S=hSum(L.concat(LK)),b=el.querySelectorAll('.hk-stats b');$('habSub').textContent=S.sub;
  if(b[0])b[0].innerHTML=S.done+`<small>/${S.n}</small>`;if(b[1])b[1].textContent=S.best;if(b[2])b[2].innerHTML=S.rate+'<small>%</small>';
  const g=[...el.querySelectorAll('[data-hg]')].find(x=>x.dataset.hg===hGr(h)),em=g&&g.querySelector('em');if(em)em.textContent=hGrpN(L.concat(LK).filter(x=>hGr(x)===hGr(h)));
  const td=el.querySelector('#hkYr i.td'),n=document.createElement('div');if(td){n.innerHTML=hHeat(null,1);const x=n.querySelector('i.td');if(x)td.replaceWith(x)}}
let hHold=null,hFired=0;
function hBind(){const el=$('habBody');
  el.onclick=e=>{if(e.target.closest('#hNew'))return hEdit(null);const g=e.target.closest('[data-hg]');if(g){const n=g.dataset.hg;const o=new Set(HAB.open||[]);o.has(n)?o.delete(n):o.add(n);HAB.open=[...o];hSave();renderHabits();return}
    const c=e.target.closest('[data-hc]');if(c){const h=hGet(c.dataset.hc);if(h)hTick(h,c);return}
    const t=e.target.closest('[data-h]');if(t)hDetail(t.dataset.h)};
  el.onpointerdown=el.onpointerup=el.onpointercancel=el.onpointermove=el.oncontextmenu=null}
function hTick(h,tile){const fx=()=>{try{navigator.vibrate&&navigator.vibrate(hDone(h,DAYK)?[20,40,20]:10)}catch(e){}if(tile&&hDone(h,DAYK)&&h.type!=='neg'){const r=tile.getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,40,true)}};
  if(h.names){const its=visibleItems().filter(i=>h.names.includes(i.item.trim()));
    if(!its.length){const d=HLOG.d[DAYK]=HLOG.d[DAYK]||{};if(d[h.id])delete d[h.id];else d[h.id]=hTarget(h);hSaveLog()}
    else{const done=hDone(h,DAYK);const nx=its.find(i=>!DAY.ticks[i.tk]);
      if(!done&&nx)setTick(nx.tk,true);else{its.forEach(i=>{delete DAY.ticks[i.tk]});const m=HLOG.d[DAYK];if(m&&m[h.id]){delete m[h.id];hSaveLog()}persistDay();applyTicks()}}
    fx();hRedraw(h);hWidget();return}
  const d=HLOG.d[DAYK]=HLOG.d[DAYK]||{};const t=hTarget(h);
  if(h.type==='neg'){d[h.id]=(d[h.id]||0)?0:1}else{const c=d[h.id]||0;d[h.id]=c>=t?0:c+1}
  if(!d[h.id])delete d[h.id];hSaveLog();try{navigator.vibrate&&navigator.vibrate(hDone(h,DAYK)?[20,40,20]:10)}catch(e){}
  if(hDone(h,DAYK)&&h.type!=='neg'){const r=tile.getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height/2,40,true)}
  hRedraw(h);if(typeof pushSync==='function')pushSync()}
/* GitHub-style grid: one column per week, Monday on top. h=null → every habit together */
function hHeat(h,weeks=12,mini){const s=hAdd(hWeekStart(DAYK),-7*(weeks-1));const L=h?[h]:hAll();let cells='',mon='';let lastM=-1;
  for(let w=0;w<weeks;w++){const d0=hAdd(s,w*7),m=new Date(d0+'T12:00').getMonth();mon+=`<span>${!mini&&m!==lastM&&w<weeks-1?new Date(d0+'T12:00').toLocaleDateString('en-GB',{month:'short'}):''}</span>`;lastM=m;
    cells+='<div class="hcol">';for(let i=0;i<7;i++){const d=hAdd(s,w*7+i);if(d>DAYK){cells+='<i class="fut"></i>';continue}
    const due=L.filter(x=>hDue(x,d)&&d>=(x.created||'0'));const ok=due.filter(x=>hDone(x,d)).length;const v=due.length?ok/due.length:0;
    cells+=`<i title="${d} ${ok}/${due.length}" style="${v?`background:${h?h.col||HCOLS[0]:(APP==='main'?'#ff2a6d':'#30d158')};opacity:${(.25+.75*v).toFixed(2)}`:''}" class="${d===DAYK?'td':''}"></i>`}cells+='</div>'}
  return `<div class="hheat${mini?' mini':''}">${mini?'':`<div class="hmon">${mon}</div>`}<div class="hcells">${cells}</div></div>`}
/* log / undo a past day for a Today-linked habit: edits that day's doc so Today and streaks stay one source */
async function hPast(h,d){if(d>DAYK)return;const p='days/d-'+d;const doc=(await load(p))||{};let nm=(doc.names||[]).slice();
  if(hDone(h,d)){nm=nm.filter(x=>!hNm(h.names,x));const m=HLOG.d[d];if(m&&m[h.id]){delete m[h.id];if(!Object.keys(m).length)delete HLOG.d[d];hSaveLog()}}
  else{const need=hTarget(h,d)-hCnt(h,d);let pool=h.once?[h.names[0]]:h.names.flatMap(n=>Array(hlItems(d,n).length).fill(n));if(!pool.length)pool=[h.names[0]];nm=nm.concat(pool.slice(0,Math.max(1,need)))}
  doc.names=nm;DNAMES[d]=nm;save(p,doc);try{navigator.vibrate&&navigator.vibrate(10)}catch(e){}}
function hRename(h){openSheet('rename','');$('sheetBody').innerHTML=`<label class="fl">Name<input class="inp" id="hrN" value="${esc(hName(h))}"></label><div class="bigbtns" style="margin-top:12px"><button class="btn" type="button" id="hrR">Reset</button><span style="flex:1"></span><button class="btn p" type="button" id="hrOk">Save</button></div>`;
  const done=()=>{hSave();hWidget();closeSheet();renderHabits()};
  $('hrOk').onclick=()=>{const v=($('hrN').value||'').trim();HAB.ren=HAB.ren||{};if(v&&v!==hDisp(h.n))HAB.ren[h.id]=v;else delete HAB.ren[h.id];done()};
  $('hrR').onclick=()=>{if(HAB.ren)delete HAB.ren[h.id];done()}}
function hSplit(h){HAB.combo=(HAB.combo||[]).filter(c=>c.id!==h.combo);hSave();closeSheet();renderHabits()}
function hCombo(h){const L=hLinked().filter(x=>!x.combo);const sel=new Set([h.id]);let nm=hDisp(h.n),once=false,every=false;
  const draw=()=>{$('sheetBody').innerHTML=`<label class="fl">Name<input class="inp" id="hcN" value="${esc(nm)}"></label><div class="dim" style="font-size:11px;margin:8px 0 4px">Combine with</div><div>${L.map(x=>`<button type="button" class="btn${sel.has(x.id)?' p':''}" data-cm="${x.id}" style="margin:2px">${esc(dn(x.n))}</button>`).join('')}</div>
    <label class="fl" style="margin-top:10px"><input type="checkbox" id="hcO"${once?' checked':''}> count once a day (any one of them)</label><label class="fl"><input type="checkbox" id="hcE"${every?' checked':''}> due every day</label>
    <div class="bigbtns" style="margin-top:12px"><span style="flex:1"></span><button class="btn p" type="button" id="hcOk">Combine</button></div>`};
  const read=()=>{nm=($('hcN').value||'').trim();once=$('hcO').checked;every=$('hcE').checked};
  openSheet('combine streaks','');draw();
  $('sheetBody').onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.cm){read();const id=b.dataset.cm;if(id!==h.id)sel.has(id)?sel.delete(id):sel.add(id);draw();return}
    if(b.id==='hcOk'){read();HAB.combo=(HAB.combo||[]).concat({id:rid(),n:nm||hDisp(h.n),names:L.filter(x=>sel.has(x.id)).map(x=>x.n),once,every});hSave();closeSheet();renderHabits()}}}
function hDetail(id){const h=hGet(id);if(!h)return;const st=hStreak(h),hU=st.unit==='wk'?'weeks':'days';
  /* a linked or combined habit is ticked in several places, so its total counts the days it was done, wherever that was */
  const total=()=>h.names?[...new Set([...Object.keys(DNAMES),...Object.keys(HLOG.d),...Object.keys(HMED),DAYK])].filter(d=>d<=DAYK&&hCnt(h,d)>=hTarget(h,d)).length:Object.values(HLOG.d).filter(x=>x[h.id]).length;
  const hist=[...Array(28)].map((_,i)=>{const d=hAdd(DAYK,-27+i);return `<button type="button" class="hday${hDone(h,d)?' ok':''}${hDue(h,d)?'':' off'}" data-hd="${d}" style="--hc:${h.col}"><span>${new Date(d+'T12:00').toLocaleDateString('en-GB',{weekday:'narrow'})}</span><b>${new Date(d+'T12:00').getDate()}</b></button>`}).join('');
  openSheet(`${h.ic||''} ${hName(h)}`,`<div class="hstats num"><div><b style="color:${h.col}">${st.n}</b><span>current ${hU}</span></div><div><b>${hBest(h)}</b><span>best ${hU}</span></div><div><b>${hRate(h,30)}%</b><span>Last 30 days</span></div><div><b>${total()}</b><span>${h.type==='neg'?'slips':'total'}</span></div></div>
    ${hHeat(h)}<div class="dim" style="font-size:11px;margin:12px 0 6px">Last 28 days</div><div class="hdays">${hist}</div>
    <div class="dim" style="font-size:11px;margin-top:10px">${h.type==='neg'?'avoid it, hold the tile if you slipped':h.type==='week'?`${h.per||3}× a week`:h.type==='days'?'on '+(h.days||[]).map(i=>DOW[i]).join(' '):'every day'}${hTarget(h)>1?` ${hTarget(h)} ${esc(h.unit||'times')} a day`:''}${h.remind?` reminder ${h.remind}`:''}</div>
    ${h.names?`<div class="dim" style="font-size:11px;margin:12px 0 4px">Folder</div><div class="seg mini" style="flex-wrap:wrap">${[...new Set([...hFolders(hLinked()).keys(),...STACK_CATS.map(hCatL)])].map(g=>`<button type="button" data-hfold="${esc(g)}" aria-pressed="${h.grp===g}">${esc(dn(g))}</button>`).join('')}</div>`:''}
    <div class="bigbtns" style="margin-top:14px">${h.names?`<button class="btn" type="button" id="hRn">Rename</button><button class="btn" type="button" id="hCb">${h.combo?'split':'combine'}</button><button class="btn" type="button" id="hHide">Hide</button>`:'<button class="btn" type="button" id="hEd">Edit</button>'}<span style="flex:1"></span><button class="btn p" type="button" id="hOk">Done</button></div>`);
  $('hOk').onclick=closeSheet;if($('hRn'))$('hRn').onclick=()=>hRename(h);if($('hCb'))$('hCb').onclick=()=>h.combo?hSplit(h):hCombo(h);if($('hEd'))$('hEd').onclick=()=>hEdit(h);if($('hHide'))$('hHide').onclick=()=>{HAB.hide=(HAB.hide||[]).concat(h.id);hSave();closeSheet();renderHabits()};
  $('sheetBody').onclick=e=>{const fo=e.target.closest('[data-hfold]');if(fo){HAB.fold={...(HAB.fold||{}),[h.id]:fo.dataset.hfold};hSave();hDetail(id);renderHabits();return}
    const b=e.target.closest('[data-hd]');if(!b)return;const d=b.dataset.hd;if(h.names){(d===DAYK?Promise.resolve(hTick(h)):hPast(h,d)).then(()=>{hDetail(id);renderHabits()});return}const o=HLOG.d[d]=HLOG.d[d]||{};if(h.type==='neg')o[h.id]=o[h.id]?0:1;else o[h.id]=hDone(h,d)?0:hTarget(h);if(!o[h.id])delete o[h.id];hSaveLog();hDetail(id);renderHabits()}}
function hEdit(h){const isNew=!h;h=h?clone(h):{id:rid(),n:'',ic:'💪',col:HCOLS[HAB.list.length%HCOLS.length],type:'daily',per:3,days:[1,2,3,4,5],q:1,unit:'',remind:'',created:DAYK};
  const draw=()=>{$('sheetBody').innerHTML=`<label class="fl">Habit<input class="inp" id="heN" value="${esc(h.n)}" placeholder="E.g. gym, skincare, no sugar"></label>
    <div class="dim" style="font-size:11px;margin:4px 0">Icon</div><div class="hicons">${HICONS.map(i=>`<button type="button" data-hi="${i}" class="${h.ic===i?'on':''}">${i}</button>`).join('')}</div>
    <div class="dim" style="font-size:11px;margin:10px 0 4px">Folder</div><div class="seg mini" style="flex-wrap:wrap">${[...new Set([hRule(h)?dpFold():'',...hLinked().map(x=>x.grp)])].map(g=>`<button type="button" data-hf="${esc(g)}" aria-pressed="${hGr(h)===g}">${g?esc(g):'none'}</button>`).join('')}</div>
    <div class="dim" style="font-size:11px;margin:10px 0 4px">Type</div><div class="seg mini">${[['daily','every day'],['days','some days'],['week','x per week'],['neg','break a habit']].map(([k,l])=>`<button type="button" data-ht="${k}" aria-pressed="${h.type===k}">${l}</button>`).join('')}</div>
    ${h.type==='days'?`<div class="hdow">${[1,2,3,4,5,6,0].map(i=>`<button type="button" data-hw="${i}" class="${(h.days||[]).includes(i)?'on':''}">${DOW[i]}</button>`).join('')}</div>`:''}
    ${h.type==='week'?`<label class="fl" style="margin-top:8px">Times per week<input class="inp num" id="heP" value="${h.per||3}" inputmode="numeric"></label>`:''}
    ${h.type!=='neg'?`<div class="fgrid4" style="margin-top:8px"><label class="fl">Times a day<input class="inp num" id="heQ" value="${h.q||1}" inputmode="numeric"></label><label class="fl">Unit (optional)<input class="inp" id="heU" value="${esc(h.unit||'')}" placeholder="Glasses, pages…"></label></div>`:''}
    <label class="fl" style="margin-top:8px">🔔 reminder<input type="time" class="inp" id="heR" value="${h.remind||''}"></label>
    <div class="bigbtns" style="margin-top:12px">${isNew?'':'<button class="btn d" type="button" id="heDel">Delete</button>'}<span style="flex:1"></span><button class="btn p" type="button" id="heOk">${isNew?'add habit':'save'}</button></div>`};
  openSheet(isNew?'new habit':'edit habit','');draw();
  const read=()=>{const v=id=>$(id)?$(id).value:null;h.n=(v('heN')||'').trim();if(v('heP')!=null)h.per=Math.max(1,Math.min(7,+v('heP')||3));if(v('heQ')!=null)h.q=Math.max(1,+v('heQ')||1);if(v('heU')!=null)h.unit=v('heU').trim();h.remind=v('heR')||''};
  $('sheetBody').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
    if(d.hi||d.hc||d.ht||d.hw||d.hf!==undefined){read();if(d.hf!==undefined){h.grp=hRule(h)&&d.hf===dpFold()?'':d.hf;const g=hLinked().find(x=>x.grp===d.hf);h.col=g?g.col:HCOLS[0]}if(d.hi)h.ic=d.hi;if(d.hc)h.col=d.hc;if(d.ht)h.type=d.ht;if(d.hw){const i=+d.hw;h.days=(h.days||[]).includes(i)?h.days.filter(x=>x!==i):(h.days||[]).concat(i)}draw();return}
    if(b.id==='heDel'){if(!b.dataset.arm){b.dataset.arm=1;b.textContent='tap again';return}HAB.list=HAB.list.filter(x=>x.id!==h.id);hSave();closeSheet();renderHabits();return}
    if(b.id==='heOk'){read();if(!h.n){fieldMsg($('heN'),'Give it a name first');return}const i=HAB.list.findIndex(x=>x.id===h.id);if(i>=0)HAB.list[i]=h;else HAB.list.push(h);hSave();hWidget();closeSheet();renderHabits();if(typeof pushSync==='function')pushSync()}}}
/* widget feed: a small summary doc any future widget can read */
let hWLast='';function hWidget(){if(!habLoaded)return;const L=hAll(),s0=hAdd(hWeekStart(DAYK),-77);
  /* g: 84 days from a Monday 11 weeks back — 1 done, 0 missed, . not due, f future */
  const g=h=>{let o='';for(let i=0;i<84;i++){const k=hAdd(s0,i);o+=k>DAYK?'f':(h.created&&k<h.created)||!hDue(h,k)?'.':hDone(h,k)?'1':'0'}return o};
  const w={day:DAYK,from:s0,items:L.map(h=>{const st=hStreak(h);return {n:hName(h),ic:h.ic,col:h.col,streak:st.n,unit:st.unit,done:hDone(h,DAYK),due:hDue(h,DAYK),c:hCnt(h,DAYK),t:hTarget(h),g:g(h)}})};
  const sig=JSON.stringify(w);if(sig===hWLast)return;hWLast=sig;save('widget/streaks',{at:new Date().toISOString(),...w},true)}
