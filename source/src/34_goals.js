/* ================= GOALS: up to three goals measured from the app's own data Trends the monthly review =================
   goals/list = {goals:[{id,name,area,src,key,start,target,from,due,woop:{o,ob,p},targets:[],ms:[{t,done}],man:[{d,v}],status,color}]}
   review/m-YYYY-MM = {at, q1, q2, change, mg, done}. Progress = how far from start to target; no deadlines, every goal is for the year. */
let GOALS={goals:[]},GSEL=null,goalsLoaded=false,GD={at:0};
const G_AREAS=['Body','Strength','Career','Money','Mind','Sleep','Other'];
const G_COLS={Body:'#ff2a6d',Strength:'#05d9e8',Career:'#bf5af2',Money:'#ffd60a',Mind:'#30d158',Sleep:'#7d7aff',Other:'#ff9f0a'};
const G_SRC=[['weight','Weight trend Body'],['waist','Waist Body'],['e1rm','Lift e1RM Gym'],['leet','LeetCode solved'],['apps','Applications sent Career'],['sleep','Sleep score, 14-day average'],['mood','Mood, 14-day average'],['ms','Milestones I tick off'],['man','A number I update']];
/* a goal id appears once: drop repeats (a stale device or a double import can write the same goals twice) and save the clean list */
function gDedupe(){const seen=new Set(),n=GOALS.goals.length;GOALS.goals=GOALS.goals.filter(g=>g&&(!g.id||!seen.has(g.id)&&seen.add(g.id)));if(GOALS.goals.length!==n)goalsSave()}
async function goalsLoad(){if(goalsLoaded)return;GOALS={goals:[],...((await load('goals/list'))||{})};goalsLoaded=true;gDedupe()}
watch('goals/list',d=>{if(d){GOALS={goals:[],...d};gDedupe();if(cur==='goals')renderGoals();if(cur==='week'&&typeof renderTargets==='function')renderTargets(true)}});
function goalsSave(){save('goals/list',GOALS);if(typeof schedWidget==='function')schedWidget()}
const gActive=()=>GOALS.goals.filter(g=>g.status!=='done'&&g.status!=='paused');

/* ---------- data: one loader feeds goals and trends ---------- */
async function gData(force){if(!force&&GD.at&&Date.now()-GD.at<90e3)return GD;
  const safe=p=>p.catch(e=>{nxErr(e,'goals data');return null});
  const [wt,wa,gym,sl,mo,he,fo,lt,ap]=await Promise.all([safe(load('body/wt')),safe(load('body/waist')),safe((typeof gymLoaded!=='undefined'&&gymLoaded)?Promise.resolve(WORKOUTS):listDocs('gym/w-').then(r=>r.map(x=>x.data).filter(Boolean))),
    safe(listDocs('sleep/w-')),safe(listDocs('mood/d-')),safe(listDocs('health/d-')),safe(load('tools/focus')),safe(load('tools/leet')),safe(load('career/apps'))]);
  if(typeof SSET!=='undefined'&&!SSET){try{const ss=await load('sleep/settings');SSET={wake:'07:30',bed:'23:00',goal:8,miss:'math',diff:2,shakes:30,snd:'rise',code:'',...(ss||{})}}catch(_){}}
  const byDay=(rows,f)=>{const m={};rows.forEach(([d,v])=>{if(d&&v!=null&&isFinite(v))m[d]=v});return Object.keys(m).sort().map(d=>[d,m[d]])};
  GD={at:Date.now()};
  GD.wtRaw=byDay(((wt&&wt.r)||[]).filter(x=>x.kg).map(x=>[String(x.t).slice(0,10),+x.kg]));
  GD.wt=gEma(GD.wtRaw,.1);
  GD.waist=byDay(((wa&&wa.r)||[]).map(x=>[String(x.t).slice(0,10),+x.cm]));
  await loadExDb();GD.gym=(gym||[]).filter(w=>w&&w.date&&w.endedAt!==null&&isLiftW(w));
  GD.sleep=byDay((sl||[]).map(r=>{try{return [r.path.slice(8),sQ(r.data)||null]}catch(_){return [null,null]}}));
  GD.mood=byDay((mo||[]).map(r=>{const xs=((r.data&&r.data.in)||[]).filter(x=>x.m);return [r.path.slice(7),xs.length?nxAvg(xs.map(moodV)):null]}));
  GD.screen=byDay((he||[]).map(r=>[r.path.slice(9),r.data&&r.data.screentime!=null?r.data.screentime/3600:null]));
  const fm={};((fo&&fo.sessions)||[]).forEach(s=>{if(s.d)fm[s.d]=(fm[s.d]||0)+(+s.min||0)});GD.focus=Object.keys(fm).sort().map(d=>[d,fm[d]/60]);
  const sv=[];Object.values((lt&&lt.items)||{}).forEach(it=>(it.attempts||[]).filter(a=>a.ok&&a.d).forEach(a=>sv.push(a.d)));GD.leet=gCum(sv);
  GD.apps=gCum(((ap&&ap.apps)||[]).filter(a=>a.applied&&a.status!=='saved').map(a=>a.applied));
  return GD}
function gEma(raw,a){if(!raw.length)return [];const out=[];let d=raw[0][0],t=raw[0][1],i=0;const end=DAYK;
  while(d<=end){while(i<raw.length&&raw[i][0]===d){t=t+a*(raw[i][1]-t);i++}out.push([d,t]);d=addDays(d,1);if(out.length>2000)break}return out}
function gCum(days){days=days.filter(Boolean).sort();const out=[];let n=0;days.forEach(d=>{n++;if(out.length&&out[out.length-1][0]===d)out[out.length-1][1]=n;else out.push([d,n])});return out}
function gRoll(s,n){return s.map((p,i)=>[p[0],nxAvg(s.filter(q=>q[0]>addDays(p[0],-n)&&q[0]<=p[0]).map(q=>q[1]))])}
function gLifts(){const m={};(GD.gym||[]).forEach(w=>(w.ex||[]).forEach(x=>{const k=norm(x.n||'');if(!k)return;const e=(x.sets||[]).filter(s=>s.t!=='w'&&s.done!==false).reduce((a,s)=>Math.max(a,e1(s)),0);if(e>0){(m[k]=m[k]||{n:x.n,c:0,pts:{}});m[k].c++;m[k].pts[w.date]=Math.max(m[k].pts[w.date]||0,e)}}));
  return Object.entries(m).map(([k,v])=>({k,n:v.n,c:v.c,s:Object.keys(v.pts).sort().map(d=>[d,v.pts[d]])})).sort((a,b)=>b.c-a.c)}
function gSeries(g){switch(g.src){case 'weight':return GD.wt||[];case 'waist':return GD.waist||[];
  case 'e1rm':{const l=gLifts().find(x=>x.k===g.key);return l?l.s:[]}
  case 'leet':return GD.leet||[];case 'apps':return GD.apps||[];case 'sleep':return gRoll(GD.sleep||[],14);case 'mood':return gRoll(GD.mood||[],14);
  case 'man':return (g.man||[]).map(x=>[x.d,+x.v]).sort((a,b)=>a[0]<b[0]?-1:1);case 'ms':return [];default:return []}}
function gUnit(g){return {weight:'kg',waist:'cm',e1rm:'kg',leet:'solved',apps:'sent',sleep:'',mood:'/ 10',ms:'',man:g.unit||''}[g.src]||''}
function gFmt(g,v){if(v==null||!isFinite(v))return '–';if(g.src==='money'||/£/.test(g.unit||''))return '£'+Math.round(v).toLocaleString('en-GB');return ['leet','apps','ms'].includes(g.src)?String(Math.round(v)):(Math.abs(v)>=100?Math.round(v).toLocaleString('en-GB'):(Math.round(v*10)/10).toString())}
/* where the goal stands: now, % done, weekly rate. `status` is the pill text: Done or the % */
function gState(g){
  if(g.src==='bin'){const pct=g.status==='done'?1:0;return {now:pct,pct,status:pct?'Done':'Not yet',label:'',series:[],rate:null}}
  if(g.src==='ms'){const ms=g.ms||[],done=ms.filter(x=>x.done).length,tot=ms.length||1;const pct=done/tot;return {now:done,pct,status:gStatus(pct),label:done+' of '+ms.length,series:[],rate:null}}
  const s=gSeries(g),now=s.length?s[s.length-1][1]:+g.start;const span=(+g.target)-(+g.start);
  const pct=span?Math.max(0,Math.min(1,(now-(+g.start))/span)):0;
  const recent=s.filter(p=>p[0]>=addDays(DAYK,-56));let rate=null;if(recent.length>=3){const x0=recent[0][0];const xs=recent.map(p=>nxDays(x0,p[0])),ys=recent.map(p=>p[1]);const mx=nxAvg(xs),my=nxAvg(ys);let nu=0,de=0;xs.forEach((x,i)=>{nu+=(x-mx)*(ys[i]-my);de+=(x-mx)**2});if(de>0)rate=nu/de*7}
  return {now,pct,status:gStatus(pct),label:gFmt(g,now)+' '+gUnit(g),series:s,rate}}
const gStatus=pct=>pct>=1?'Done':Math.min(99,Math.round(pct*100))+'%';
const gPill=s=>s==='Done'?'nx-ok':'';


/* ---------- views ---------- */
/* the monthly review lives on the Plan page: old links and queued notifications still land on it */
NX_SUB.goals=s=>{if(s==='review')go('week/month')};
/* ---------- the Goals page ----------
   Built on the goal-setting research: no cap on how many: a year list of goals, each specific and
   measured (Locke & Latham), progress visible
   with a one-tap update (monitoring progress raises attainment, Harkin et al. 2016), and an optional
   if-then plan for the main obstacle (implementation intentions / WOOP, Gollwitzer & Sheeran, Oettingen).
   Setup is one short sheet: what, how it's measured. */
const G_TRACK=[['man','I’ll update it'],['weight','Bodyweight'],['waist','Waist'],['e1rm','A lift (e1RM)'],['sleep','Sleep score'],['mood','Mood'],['leet','LeetCode solved'],['apps','Applications sent']];
const G_OLD=['leet','apps'];/* no longer offered for a new goal. A goal that has one keeps it */
const G_AREA_OF={weight:'Body',waist:'Body',e1rm:'Strength',sleep:'Sleep',mood:'Mind',leet:'Career',apps:'Career'};
function gCard(g){const s=gState(g),w=g.woop||{};
  let body='';
  if(g.src==='ms'){const ms=g.ms||[];const nx=ms.findIndex(m=>!m.done);
    body=`<div class="g2-num"><b class="num">${ms.filter(m=>m.done).length}</b><span>/ ${ms.length} steps</span></div><div class="g2-bar"><i style="width:${(s.pct*100).toFixed(1)}%"></i></div>
      <ol class="g2-ms">${ms.map((m,i)=>`<li><button type="button" data-gms="${g.id}:${i}" aria-pressed="${!!m.done}" class="${i===nx?'gnext':''}"><i></i><span>${esc(m.t)}</span></button></li>`).join('')}</ol>`}
  else if(g.src==='bin')body=`<button type="button" class="g2-bin" data-gdone="${g.id}">Mark as achieved</button>`;
  else{const u=gUnit(g);const foot=s.rate!=null?nxSign(s.rate,Math.abs(s.rate)<10?1:0)+(u?' '+u:'')+' a week':'';
    body=`<div class="g2-num"><b class="num">${gFmt(g,s.now)}</b><span>/ ${gFmt(g,+g.target)}${u?' '+esc(u):''}</span></div>
      <div class="g2-bar"><i style="width:${(s.pct*100).toFixed(1)}%"></i></div>
      <div class="g2-foot"><span>${esc(foot)}</span>${g.src==='man'?`<button type="button" class="g2-upd" data-gupd="${g.id}">Update</button>`:''}</div>
      <form class="g2-log" data-glog="${g.id}" hidden><input class="inp num" type="number" inputmode="decimal" step="any" placeholder="${esc(gFmt(g,s.now))}" required><button class="btn p sm" type="submit">Save</button></form>`}
  const plan=w.ob&&w.p?`<p class="g2-if"><i>If</i> ${esc(w.ob)} <i>then</i> ${esc(w.p)}</p>`:w.p?`<p class="g2-if">${esc(w.p)}</p>`:'';
  return `<article class="g2-card"><header><span class="g2-st${s.status==='Done'?' ok':''}">${s.status}</span><button type="button" class="g2-edb" data-gedit="${g.id}">Edit</button></header>
    <h3>${esc(g.name)}</h3>${body}${plan}</article>`}
async function renderGoals(){const el=$('goalPane');if(!el)return;
  if(!goalsLoaded||!GD.at)el.innerHTML='';
  try{await goalsLoad();await gData()}catch(e){nxErr(e,'goals')}
  const act=gActive();$('goalsSub').textContent=act.length+' active';
  const done=GOALS.goals.filter(g=>g.status==='done'||g.status==='paused');
  let h='<div class="g2">';
  h+=act.length?act.map(gCard).join(''):`<div class="g2-empty"><b>No goals yet</b><button type="button" class="btn p" id="gNew">Set a goal</button></div>`;
  if(act.length)h+=`<button type="button" class="g2-add" id="gNew"><span>+ New goal</span><em>${act.length} active</em></button>`;
  if(done.length)h+=`<details class="g2-done"><summary>Completed and paused<em>${done.length}</em></summary>${done.map(g=>`<button type="button" class="g2-old" data-gedit="${g.id}"><span>${esc(g.name)}</span><em>${g.status==='done'?'Done':'Paused'}</em></button>`).join('')}</details>`;
  el.innerHTML=h+'</div>';el.onclick=goalClick;el.onsubmit=goalLog}
function goalClick(e){if(e.target.closest('#gNew'))return goalEdit(null);
  const ed=e.target.closest('[data-gedit]');if(ed)return goalEdit(ed.dataset.gedit);
  const up=e.target.closest('[data-gupd]');if(up){const f=document.querySelector(`[data-glog="${CSS.escape(up.dataset.gupd)}"]`);if(f){f.hidden=!f.hidden;if(!f.hidden)f.querySelector('input').focus()}return}
  const ms=e.target.closest('[data-gms]');if(ms){const [id,i]=ms.dataset.gms.split(':');const g=GOALS.goals.find(x=>x.id===id);if(!g)return;const m=g.ms[+i];m.done=!m.done;m.at=m.done?DAYK:null;
    if(g.ms.length&&g.ms.every(x=>x.done)){g.status='done';g.doneAt=DAYK}goalsSave();if(m.done&&typeof burstEl==='function')burstEl(ms,30);renderGoals();return}
  const bd=e.target.closest('[data-gdone]');if(bd){const g=GOALS.goals.find(x=>x.id===bd.dataset.gdone);if(g){g.status='done';g.doneAt=DAYK;goalsSave();if(typeof burstEl==='function')burstEl(bd,40,true);renderGoals()}}}
function goalLog(e){const f=e.target.closest('[data-glog]');if(!f)return;e.preventDefault();const g=GOALS.goals.find(x=>x.id===f.dataset.glog);const inp=f.querySelector('input');
  if(!g||inp.value==='')return;g.man=(g.man||[]).filter(x=>x.d!==DAYK).concat({d:DAYK,v:+inp.value});goalsSave();renderGoals()}

/* ---------- new / edit goal: one short sheet ---------- */
function goalEdit(id){const ex=id&&GOALS.goals.find(x=>x.id===id);
  const g=ex?JSON.parse(JSON.stringify(ex)):{id:rid(),name:'',src:'man',key:'',start:'',target:'',unit:'',from:DAYK,woop:{},targets:[],ms:[],man:[],status:'active'};
  const ty=g.src==='ms'?'ms':g.src==='bin'?'bin':'num';const lifts=gLifts();const w=g.woop||{};
  openSheet(ex?'edit goal':'new goal',`<div class="g2-ed">
    <textarea class="g2-name" id="gN" rows="2" placeholder="I will…" autocomplete="off">${esc(g.name)}</textarea>
    <div class="g2-lab">Measured by</div>
    <div class="g2-ty" id="gTy">${[['num','A number'],['ms','Steps'],['bin','Done or not']].map(([k,l])=>`<button type="button" data-ty="${k}" aria-pressed="${ty===k}">${l}</button>`).join('')}</div>
    <div id="gNum" ${ty==='num'?'':'hidden'}>
      <select class="inp" id="gS">${G_TRACK.filter(([v])=>v===g.src||!G_OLD.includes(v)).map(([v,l])=>`<option value="${v}" ${v===g.src?'selected':''}>${l}</option>`).join('')}</select>
      <select class="inp" id="gK" ${g.src==='e1rm'?'':'hidden'}>${lifts.map(l=>`<option value="${esc(l.k)}" ${l.k===g.key?'selected':''}>${esc(l.n)}</option>`).join('')}</select>
      <div class="g2-nums"><label>Now<input class="inp num" id="gSt" type="number" inputmode="decimal" step="any" value="${esc(g.start)}"></label><span>→</span><label>Target<input class="inp num" id="gT" type="number" inputmode="decimal" step="any" value="${esc(g.target)}"></label><label>Unit<input class="inp" id="gU" value="${esc(g.src==='man'?g.unit||'':gUnit(g))}" placeholder="kg"></label></div>
    </div>
    <textarea class="inp" id="gMs" rows="4" placeholder="One step per line" ${ty==='ms'?'':'hidden'}>${esc((g.ms||[]).map(m=>m.t).join('\n'))}</textarea>
    <details class="g2-more" ${w.ob||w.p?'open':''}><summary>If–then plan</summary>
      <input class="inp" id="gIf" value="${esc(w.ob||'')}" placeholder="If… (what’s most likely to stop you)"><input class="inp" id="gThen" value="${esc(w.p||'')}" placeholder="Then I will…"></details>
    <button type="button" class="btn p g2-save" id="gSave">${ex?'Save':'Set goal'}</button>
    ${ex?`<div class="g2-acts">${ex.status==='active'?'<button type="button" class="btn" data-gst="done">Mark achieved</button><button type="button" class="btn" data-gst="paused">Pause</button>':'<button type="button" class="btn" data-gst="active">Make active</button>'}<button type="button" class="btn d" id="gDel">Delete</button></div>`:''}</div>`);
  let T=ty;const sb=$('sheetBody');
  const fill=()=>{const src=$('gS').value;$('gK').hidden=src!=='e1rm';$('gU').disabled=src!=='man';if(src!=='man')$('gU').value=gUnit({src});
    if(src==='man'||(ex&&src===ex.src))return;const s=gSeries({src,key:$('gK').value});if(s.length)$('gSt').value=Math.round(s[s.length-1][1]*10)/10};
  sb.onchange=e=>{if(e.target.id==='gS'||e.target.id==='gK')fill()};
  if(!ex)fill();
  sb.onclick=e=>{const t=e.target.closest('[data-ty]');if(t){T=t.dataset.ty;sb.querySelectorAll('#gTy [data-ty]').forEach(b=>b.setAttribute('aria-pressed',b===t));$('gNum').hidden=T!=='num';$('gMs').hidden=T!=='ms';return}
    const st=e.target.closest('[data-gst]');if(st){
      const o=GOALS.goals.find(x=>x.id===g.id);
      o.status=st.dataset.gst;if(o.status==='done')o.doneAt=DAYK;goalsSave();closeSheet();renderGoals();return}
    const del=e.target.closest('#gDel');if(del){if(!del.dataset.arm){del.dataset.arm=1;del.textContent='Tap again to delete';return}GOALS.goals=GOALS.goals.filter(x=>x.id!==g.id);goalsSave();closeSheet();renderGoals();return}
    if(!e.target.closest('#gSave'))return;
    const name=$('gN').value.trim();if(!name){$('gN').focus();return}
    g.name=name;delete g.due;g.woop={...(g.woop||{}),ob:$('gIf').value.trim(),p:$('gThen').value.trim()};
    if(T==='ms'){const old=g.ms||[];const ms=$('gMs').value.split('\n').map(x=>x.trim()).filter(Boolean).map(t=>old.find(m=>m.t===t)||{t,done:false});if(!ms.length){fieldMsg($('gMs'),'Write at least one step');return}g.src='ms';g.ms=ms;g.start=0;g.target=ms.length}
    else if(T==='bin'){g.src='bin';g.start=0;g.target=1}
    else{if($('gT').value===''){$('gT').focus();return}const src=$('gS').value;g.src=src;g.key=src==='e1rm'?$('gK').value:'';g.start=+$('gSt').value||0;g.target=+$('gT').value;if(src==='man')g.unit=$('gU').value.trim()}
    g.area=G_AREA_OF[g.src]||g.area||'Other';g.color=G_COLS[g.area];
    const i=GOALS.goals.findIndex(x=>x.id===g.id);if(i>=0)GOALS.goals[i]=g;else GOALS.goals.push(g);goalsSave();closeSheet();renderGoals()};
  if(!ex)setTimeout(()=>$('gN')&&$('gN').focus(),80)}

/* Week: each linked target shows which goal it feeds */
function goalChip(key){if(!goalsLoaded)return '';const g=gActive().find(x=>(x.targets||[]).includes(key));return g?`<span class="nx-pill" style="margin-left:6px;font-size:10.5px;padding:1px 7px;vertical-align:1px;background:${(g.color||NXC.pink)}22;color:${g.color||NXC.pink}">${esc(g.name.length>22?g.name.slice(0,21)+'…':g.name)}</span>`:''}

/* ---------- the month: goals for it, and the monthly review (both on the Plan page) ----------
   review/m-<month>.mg = [{id,t,done}] are the goals for the month AFTER it, next to the one change picked in the same review.
   One copy of each doc is kept in MDOC, so the card, the review and other devices never overwrite each other. */
function tMonth(s,off,m){const d=new Date(m+'-15T12:00');d.setDate(1);d.setMonth(d.getMonth()-off);const a=ymd(d).slice(0,7);return s.filter(p=>p[0].slice(0,7)===a)}
const MDOC={},MAT={};
const mShift=(m,n)=>{const d=new Date(m+'-15T12:00');d.setMonth(d.getMonth()+n);return ymd(d).slice(0,7)},mName=m=>new Date(m+'-15T12:00').toLocaleDateString('en-GB',{month:'long'});
async function mDoc(m){const at=MAT[m]||0;
  if(!MDOC[m])watch('review/m-'+m,d=>{if(d){MDOC[m]=d;mgPaint()}});
  /* never reread over an edit the server hasn't got yet */
  const p='review/m-'+m,wait=pend[p]!=null||busy[p]||LS.get('outbox:'+p);
  if(!MDOC[m]||(!wait&&Date.now()-at>5e3)){const d=(await load('review/m-'+m))||{};if(!MDOC[m]||(MAT[m]||0)===at)MDOC[m]=d}
  return MDOC[m]}
function mSave(m,now){MAT[m]=Date.now();save('review/m-'+m,MDOC[m],now)}
const mgOf=m=>(MDOC[m]&&MDOC[m].mg)||[];
/* tick: this month's goals can be ticked off; next month's are only listed */
const mgRows=(m,tick)=>mgOf(m).map(g=>`<div class="mg-row${tick&&g.done?' done':''}">${tick?`<button type="button" class="mg-t" data-mgt="${m}:${g.id}" aria-pressed="${!!g.done}"><i></i><span>${esc(g.t)}</span></button>`:`<span class="mg-t"><span>${esc(g.t)}</span></span>`}<button type="button" class="mg-x" data-mgx="${m}:${g.id}" aria-label="Remove ${esc(g.t)}">×</button></div>`).join('');
const mgCount=m=>{const a=mgOf(m);return a.length?a.filter(g=>g.done).length+' of '+a.length:''};
const mgBlock=(m,tick)=>`<div data-mgl="${m}" data-tick="${tick?1:''}">${mgRows(m,tick)}</div><form class="mg-add" data-mgf="${m}"><input class="nx-inp" maxlength="140" autocomplete="off" aria-label="New goal for ${mName(mShift(m,1))}" placeholder="Add a goal for ${mName(mShift(m,1))}"><button type="submit" class="btn sm">Add</button></form>`;
/* repaints only the lists, so whatever is being typed stays put */
function mgPaint(){document.querySelectorAll('[data-mgl]').forEach(e=>{e.innerHTML=mgRows(e.dataset.mgl,!!e.dataset.tick)});document.querySelectorAll('[data-mgc]').forEach(e=>{e.textContent=mgCount(e.dataset.mgc)})}
function mgAdd(f){const m=f.dataset.mgf,inp=f.querySelector('input'),t=inp.value.trim();if(!t||!MDOC[m])return;inp.value='';MDOC[m].mg=[...mgOf(m),{id:rid(),t,done:false}];mSave(m);mgPaint()}
document.addEventListener('submit',e=>{const f=e.target.closest('[data-mgf]');if(f){e.preventDefault();mgAdd(f)}});
document.addEventListener('click',e=>{const b=e.target.closest('[data-mgt],[data-mgx]');if(!b)return;const [m,id]=(b.dataset.mgt||b.dataset.mgx).split(':'),g=mgOf(m).find(x=>x.id===id);if(!g)return;
  if(b.dataset.mgx)MDOC[m].mg=mgOf(m).filter(x=>x!==g);else{g.done=!g.done;if(g.done&&typeof burstEl==='function')burstEl(b,30)}
  mSave(m);mgPaint()});

/* ---------- monthly review (last Sunday of the month, 19:00), under the weekly one ---------- */
function lastSunday(dk){const d=new Date(dk+'T12:00');d.setMonth(d.getMonth()+1,0);while(d.getDay()!==0)d.setDate(d.getDate()-1);return ymd(d)}
function reviewDueOn(dk){return dk===lastSunday(dk)&&!(MDOC[dk.slice(0,7)]||{}).done}
mDoc(DAYK.slice(0,7)).catch(()=>{});
NX_SUB.week=s=>{if(s!=='month')return;let n=0;const iv=setInterval(()=>{const el=$('wkMonth');if(cur!=='week'||n++>40)return clearInterval(iv);
  /* the weekly review above it loads late and would push it down */
  if(el&&el.firstChild&&document.querySelector('#wkReview .wr-top')){clearInterval(iv);el.scrollIntoView({behavior:'smooth',block:'start'})}},150)};
/* the month on show: the one picked with the arrows, else last month for the first seven days while its review isn't finished, else this month */
let MRSEL=null;
const mrMonth=()=>{const m=DAYK.slice(0,7),p=mShift(m,-1);return MRSEL||(+DAYK.slice(8)<=7&&!(MDOC[p]||{}).done?p:m)};
/* answers still waiting on a typing pause go into the month they were typed for */
function mrFlush(){const el=$('wkMonth');if(el&&el._t){clearTimeout(el._t);el._t=0;el._save(true)}}
async function renderMonth(){const el=$('wkMonth');if(!el||el.contains(document.activeElement))return;const now=DAYK.slice(0,7);await mDoc(mShift(now,-1));
  const mon=mrMonth(),prevM=mShift(mon,-1);const [R1,P0]=await Promise.all([mDoc(mon),mDoc(prevM)]);await goalsLoad();await gData();if(mon!==mrMonth())return;
  const ls=lastSunday(mon+'-15');
  /* three lines written from the data */
  const lines=[];const lifts=gLifts().slice(0,3).map(l=>{const c=tMonth(l.s,0,mon),p=tMonth(l.s,1,mon);return c.length&&p.length?[l.n,Math.max(...c.map(x=>x[1]))-Math.max(...p.map(x=>x[1]))]:null}).filter(Boolean).sort((a,b)=>b[1]-a[1]);
  if(lifts.length&&lifts[0][1]>0)lines.push(['nx-ok','Win',`${lifts[0][0]} e1RM up ${Math.round(lifts[0][1])} kg on the month before.`]);
  if(mon>=mShift(now,-1)&&typeof moodData==='function'&&typeof moodEffects==='function'){try{if(!MI)MI=await moodData();const ef=moodEffects(MI).filter(x=>x.d>0)[0];if(ef)lines.push(['nx-cy','Pattern',`Your best days followed: ${ef.l.toLowerCase()} (${nxSign(ef.d)} mood).`])}catch(e){}}
  if(P0.change)lines.push(['','Last month',`Your one change was: ${P0.change}${P0.kept!=null?(P0.kept?' kept':' not kept'):''}`]);
  if(el.contains(document.activeElement)||mon!==mrMonth())return;mrFlush();
  el.innerHTML=`<div class="nx"><div class="nx-card" style="background:radial-gradient(120% 100% at 0% 0%,rgba(255,42,109,.16),transparent 60%),rgba(255,255,255,.045)">
    <div class="nx-xs" style="text-transform:uppercase;letter-spacing:.06em;font-weight:600">Monthly review ${nxDate(ls)}</div><div class="nx-split"><div class="nx-t1" style="font-size:22px">${mName(mon)}${mon.slice(0,4)!==now.slice(0,4)?' '+mon.slice(0,4):''}</div><span style="display:flex;gap:6px"><button type="button" class="iconbtn" data-rm="-1" aria-label="Previous month" style="min-width:44px;height:44px">‹</button><button type="button" class="iconbtn" data-rm="1" aria-label="Next month" style="min-width:44px;height:44px"${mon>=now?' disabled':''}>›</button></span></div>
    <div class="nx-s" style="margin-top:4px">${R1.done?'Done for this month. You can still edit it.':DAYK<ls?`Opens properly on ${nxDate(ls)}, but you can fill it in any time. About 15 minutes.`:'About 15 minutes. The numbers are filled in, you answer a few questions.'}</div></div>
  ${mgOf(prevM).length?`<div class="nx-card"><div class="nx-h"><span>${mName(mon)} goals</span><em data-mgc="${prevM}">${mgCount(prevM)}</em></div><div data-mgl="${prevM}" data-tick="1">${mgRows(prevM,true)}</div></div>`:''}
  ${lines.length?`<div class="nx-card"><div class="nx-h"><span>What the data says</span></div><div style="display:grid;gap:12px">${lines.map(([c,l,t])=>`<div style="display:flex;gap:12px"><span class="nx-pill ${c}" style="height:fit-content;min-width:64px;justify-content:center">${l}</span><span style="font-size:13.5px;color:#d1d1d6">${esc(t)}</span></div>`).join('')}</div></div>`:''}
  ${P0.change&&P0.kept==null?`<div class="nx-card"><div class="nx-split"><span class="nx-t2">Did you keep last month's change?</span></div><div class="nx-s" style="margin:6px 0 10px">${esc(P0.change)}</div><div class="nx-btns"><button type="button" class="nx-btn2" data-rkept="1">Kept it</button><button type="button" class="nx-btn2" data-rkept="0">Didn't</button></div></div>`:''}
  <div class="nx-field"><label for="rQ1">What worked?</label><textarea class="nx-inp" id="rQ1" rows="3">${esc(R1.q1||'')}</textarea></div>
  <div class="nx-field"><label for="rQ2">What didn't?</label><textarea class="nx-inp" id="rQ2" rows="3">${esc(R1.q2||'')}</textarea></div>
  <div class="nx-field"><label for="rCh">One change for next month</label><textarea class="nx-inp" id="rCh" rows="2" placeholder="One specific change beats several vague ones">${esc(R1.change||'')}</textarea></div>
  <div class="nx-card"><div class="nx-h"><span>Goals for ${mName(mShift(mon,1))}</span></div>${mgBlock(mon,false)}</div>
  <button type="button" class="nx-btnp" id="rDone">${R1.done?'Save changes':'Finish review'}</button></div>`;
  const persist=now=>{Object.assign(MDOC[mon],{q1:$('rQ1').value,q2:$('rQ2').value,change:$('rCh').value.trim(),at:new Date().toISOString()});mSave(mon,now)};
  el._save=persist;el.oninput=e=>{if(e.target.matches('textarea')){clearTimeout(el._t);el._t=setTimeout(()=>{el._t=0;persist()},700)}};el.onchange=e=>{if(e.target.matches('textarea')){clearTimeout(el._t);el._t=0;persist()}};
  el.onclick=e=>{const ar=e.target.closest('[data-rm]');if(ar){mrFlush();MRSEL=mShift(mon,+ar.dataset.rm);if(document.activeElement)document.activeElement.blur();renderMonth().catch(x=>nxErr(x,'monthly review'));return}
    const k=e.target.closest('[data-rkept]');if(k){MDOC[prevM].kept=k.dataset.rkept==='1';mSave(prevM);k.blur();renderMonth();return}
    const b=e.target.closest('#rDone');if(b){clearTimeout(el._t);el._t=0;MRSEL=mon;mgAdd(el.querySelector('[data-mgf]'));MDOC[mon].done=true;persist(true);
      if(typeof pushCancel==='function')pushCancel('rev:'+ls);if(typeof burstEl==='function')burstEl(b,60,true);b.blur();renderMonth()}}}
/* Plan: this month's goals and the one change, both picked in last month's review (goals can be added here too) */
async function renderWeekChange(){const el=$('weekChange');if(!el)return;const mon=DAYK.slice(0,7),prevM=mShift(mon,-1),P0=await mDoc(prevM);if(el.contains(document.activeElement))return mgPaint();
  el.innerHTML=`<div class="nx" style="padding:0"><div class="nx-card"><div class="nx-h"><span>${mName(mon)} goals</span><em data-mgc="${prevM}">${mgCount(prevM)}</em></div>${mgBlock(prevM,true)}
    ${P0.change?`<div class="mg-ch"><span class="nx-pill nx-pk">One change</span><span>${esc(P0.change)}</span></div>`:''}</div></div>`}
