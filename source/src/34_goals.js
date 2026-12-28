/* ================= GOALS: up to three goals measured from the app's own data Trends the monthly review =================
   goals/list = {goals:[{id,name,area,src,key,start,target,from,due,woop:{o,ob,p},targets:[],ms:[{t,done}],man:[{d,v}],status,color}]}
   review/m-YYYY-MM = {at, q1, q2, change, goal, done, snap}. Pace = straight line from start (on `from`) to target (on `due`). */
let GOALS={goals:[]},GOALV=LS.get('goalv')||'goals',GSEL=null,goalsLoaded=false,GD={at:0};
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
function gLifts(){const m={};(GD.gym||[]).forEach(w=>(w.ex||[]).forEach(x=>{const k=norm(x.n||'');if(!k)return;const e=(x.sets||[]).filter(s=>s.t!=='w'&&s.done!==false).reduce((a,s)=>Math.max(a,(+s.kg||0)*(1+(+s.r||0)/30)),0);if(e>0){(m[k]=m[k]||{n:x.n,c:0,pts:{}});m[k].c++;m[k].pts[w.date]=Math.max(m[k].pts[w.date]||0,e)}}));
  return Object.entries(m).map(([k,v])=>({k,n:v.n,c:v.c,s:Object.keys(v.pts).sort().map(d=>[d,v.pts[d]])})).sort((a,b)=>b.c-a.c)}
function gSeries(g){switch(g.src){case 'weight':return GD.wt||[];case 'waist':return GD.waist||[];
  case 'e1rm':{const l=gLifts().find(x=>x.k===g.key);return l?l.s:[]}
  case 'leet':return GD.leet||[];case 'apps':return GD.apps||[];case 'sleep':return gRoll(GD.sleep||[],14);case 'mood':return gRoll(GD.mood||[],14);
  case 'man':return (g.man||[]).map(x=>[x.d,+x.v]).sort((a,b)=>a[0]<b[0]?-1:1);case 'ms':return [];default:return []}}
function gUnit(g){return {weight:'kg',waist:'cm',e1rm:'kg',leet:'solved',apps:'sent',sleep:'',mood:'/ 10',ms:'',man:g.unit||''}[g.src]||''}
function gFmt(g,v){if(v==null||!isFinite(v))return '–';if(g.src==='money'||/£/.test(g.unit||''))return '£'+Math.round(v).toLocaleString('en-GB');return ['leet','apps','ms'].includes(g.src)?String(Math.round(v)):(Math.abs(v)>=100?Math.round(v).toLocaleString('en-GB'):(Math.round(v*10)/10).toString())}
/* where the goal stands: now, % done, % of time gone, weekly rate, ETA */
function gState(g){
  if(g.src==='bin'){const pace=gPaceP(g),pct=g.status==='done'?1:0;return {now:pct,pct,pace,status:pct?'Done':gStatus(0,0),label:'',series:[],rate:null,eta:null,need:null}}
  if(g.src==='ms'){const ms=g.ms||[],done=ms.filter(x=>x.done).length,tot=ms.length||1;const pace=gPaceP(g);const pct=done/tot;return {now:done,pct,pace,status:gStatus(pct,pace),label:done+' of '+ms.length,series:[],rate:null,eta:null,need:null}}
  const s=gSeries(g),now=s.length?s[s.length-1][1]:+g.start;const span=(+g.target)-(+g.start);
  const pct=span?Math.max(0,Math.min(1,(now-(+g.start))/span)):0,pace=gPaceP(g);
  const recent=s.filter(p=>p[0]>=addDays(DAYK,-56));let rate=null;if(recent.length>=3){const x0=recent[0][0];const xs=recent.map(p=>nxDays(x0,p[0])),ys=recent.map(p=>p[1]);const mx=nxAvg(xs),my=nxAvg(ys);let nu=0,de=0;xs.forEach((x,i)=>{nu+=(x-mx)*(ys[i]-my);de+=(x-mx)**2});if(de>0)rate=nu/de*7}
  const left=Math.max(0,(+g.target)-now),weeksLeft=Math.max(.1,nxDays(DAYK,g.due)/7);const need=((+g.target)-now)/weeksLeft;
  let eta=null;if(rate&&Math.sign(rate)===Math.sign((+g.target)-now)&&Math.abs(rate)>1e-6){const wks=((+g.target)-now)/rate;if(wks<520)eta=addDays(DAYK,Math.round(wks*7))}
  return {now,pct,pace,status:gStatus(pct,pace),label:gFmt(g,now)+' '+gUnit(g),series:s,rate,eta,need,left}}
function gPaceP(g){const tot=nxDays(g.from,g.due);return tot>0?Math.max(0,Math.min(1,nxDays(g.from,DAYK)/tot)):1}
function gStatus(pct,pace){if(pct>=1)return 'Done';if(pct>=pace+.05)return 'Ahead';if(pct>=pace-.05)return 'On pace';return 'Behind'}
const gPill=s=>({'On pace':'nx-ok','Ahead':'nx-cy','Behind':'nx-bad','Done':'nx-ok'}[s]||'');

/* ---------- views ---------- */
function setGoalV(v){if(!['goals','trends','review'].includes(v))v='goals';GOALV=v;LS.set('goalv',v);document.querySelectorAll('#goalSeg [data-gv]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gv===v));return renderGoals()}
NX_SUB.goals=setGoalV;
document.addEventListener('click',e=>{const b=e.target.closest('#goalSeg [data-gv]');if(b){setGoalV(b.dataset.gv).then(()=>{if(typeof staggerIn==='function')staggerIn($('goalPane'))})}});
/* ---------- the Goals page ----------
   Built on the goal-setting research: no cap on how many: a year list of goals, each specific and
   measured (Locke & Latham), a deadline (end of the year by default), progress visible
   against pace with a one-tap update (monitoring progress raises attainment, Harkin et al. 2016), and an optional
   if-then plan for the main obstacle (implementation intentions / WOOP, Gollwitzer & Sheeran, Oettingen).
   Setup is one short sheet: what, how it's measured, by when. */
/* default deadline: 31 Dec this year, or next year once fewer than 60 days are left */
const gYearEnd=()=>{let y=+DAYK.slice(0,4);if(nxDays(DAYK,y+'-12-31')<60)y++;return y+'-12-31'};
const G_TRACK=[['man','I’ll update it'],['weight','Bodyweight'],['waist','Waist'],['e1rm','A lift (e1RM)'],['sleep','Sleep score'],['mood','Mood'],['leet','LeetCode solved'],['apps','Applications sent']];
const G_AREA_OF={weight:'Body',waist:'Body',e1rm:'Strength',sleep:'Sleep',mood:'Mind',leet:'Career',apps:'Career'};
function gLeft(g){const d=nxDays(DAYK,g.due);return d<0?'Overdue':d<=13?d+(d===1?' day':' days')+' left':Math.round(d/7)+' wks left'}
function gCard(g){const s=gState(g),st=g.src==='bin'?(nxDays(DAYK,g.due)<0?'Behind':'On pace'):s.status;
  const pill={'Ahead':'ah','On pace':'ok','Behind':'bh','Done':'ok'}[st]||'';const w=g.woop||{};
  let body='';
  if(g.src==='ms'){const ms=g.ms||[];const nx=ms.findIndex(m=>!m.done);
    body=`<div class="g2-num"><b class="num">${ms.filter(m=>m.done).length}</b><span>/ ${ms.length} steps</span></div><div class="g2-bar"><i style="width:${(s.pct*100).toFixed(1)}%"></i><b style="left:${(s.pace*100).toFixed(1)}%"></b></div>
      <ol class="g2-ms">${ms.map((m,i)=>`<li><button type="button" data-gms="${g.id}:${i}" aria-pressed="${!!m.done}" class="${i===nx?'gnext':''}"><i></i><span>${esc(m.t)}</span></button></li>`).join('')}</ol>`}
  else if(g.src==='bin')body=`<button type="button" class="g2-bin" data-gdone="${g.id}">Mark as achieved</button>`;
  else{const u=gUnit(g);const foot=s.status==='Behind'&&s.need!=null?'Needs '+nxSign(s.need,Math.abs(s.need)<10?1:0)+(u?' '+u:'')+' a week':s.rate!=null?nxSign(s.rate,Math.abs(s.rate)<10?1:0)+(u?' '+u:'')+' a week':'';
    body=`<div class="g2-num"><b class="num">${gFmt(g,s.now)}</b><span>/ ${gFmt(g,+g.target)}${u?' '+esc(u):''}</span></div>
      <div class="g2-bar"><i style="width:${(s.pct*100).toFixed(1)}%"></i><b style="left:${(s.pace*100).toFixed(1)}%"></b></div>
      <div class="g2-foot"><span>${esc(foot)}</span>${g.src==='man'?`<button type="button" class="g2-upd" data-gupd="${g.id}">Update</button>`:''}</div>
      <form class="g2-log" data-glog="${g.id}" hidden><input class="inp num" type="number" inputmode="decimal" step="any" placeholder="${esc(gFmt(g,s.now))}" required><button class="btn p sm" type="submit">Save</button></form>`}
  const plan=w.ob&&w.p?`<p class="g2-if"><i>If</i> ${esc(w.ob)} <i>then</i> ${esc(w.p)}</p>`:w.p?`<p class="g2-if">${esc(w.p)}</p>`:'';
  return `<article class="g2-card"><header><span class="g2-st ${pill}">${st}</span><span class="g2-due">${gLeft(g)}</span><button type="button" class="g2-edb" data-gedit="${g.id}">Edit</button></header>
    <h3>${esc(g.name)}</h3>${body}${plan}</article>`}
async function renderGoals(){const el=$('goalPane');if(!el)return;document.querySelectorAll('#goalSeg [data-gv]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gv===GOALV));
  if(!goalsLoaded||!GD.at)el.innerHTML='';
  try{await goalsLoad();await gData()}catch(e){nxErr(e,'goals')}
  const act=gActive();$('goalsSub').textContent=act.length+' active';
  if(GOALV==='trends')return renderTrends(el);if(GOALV==='review')return goalReview(el);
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
  const g=ex?JSON.parse(JSON.stringify(ex)):{id:rid(),name:'',src:'man',key:'',start:'',target:'',unit:'',from:DAYK,due:gYearEnd(),woop:{},targets:[],ms:[],man:[],status:'active'};
  const ty=g.src==='ms'?'ms':g.src==='bin'?'bin':'num';const lifts=gLifts();const w=g.woop||{};
  const BY=[['4 weeks',28],['12 weeks',84],['6 months',182],['End of year','ye']];const curDays=nxDays(g.from,g.due);
  openSheet(ex?'edit goal':'new goal',`<div class="g2-ed">
    <textarea class="g2-name" id="gN" rows="2" placeholder="I will…" autocomplete="off">${esc(g.name)}</textarea>
    <div class="g2-lab">Measured by</div>
    <div class="g2-ty" id="gTy">${[['num','A number'],['ms','Steps'],['bin','Done or not']].map(([k,l])=>`<button type="button" data-ty="${k}" aria-pressed="${ty===k}">${l}</button>`).join('')}</div>
    <div id="gNum" ${ty==='num'?'':'hidden'}>
      <select class="inp" id="gS">${G_TRACK.map(([v,l])=>`<option value="${v}" ${v===g.src?'selected':''}>${l}</option>`).join('')}</select>
      <select class="inp" id="gK" ${g.src==='e1rm'?'':'hidden'}>${lifts.map(l=>`<option value="${esc(l.k)}" ${l.k===g.key?'selected':''}>${esc(l.n)}</option>`).join('')}</select>
      <div class="g2-nums"><label>Now<input class="inp num" id="gSt" type="number" inputmode="decimal" step="any" value="${esc(g.start)}"></label><span>→</span><label>Target<input class="inp num" id="gT" type="number" inputmode="decimal" step="any" value="${esc(g.target)}"></label><label>Unit<input class="inp" id="gU" value="${esc(g.src==='man'?g.unit||'':gUnit(g))}" placeholder="kg"></label></div>
    </div>
    <textarea class="inp" id="gMs" rows="4" placeholder="One step per line" ${ty==='ms'?'':'hidden'}>${esc((g.ms||[]).map(m=>m.t).join('\n'))}</textarea>
    <div class="g2-lab">By</div>
    <div class="g2-ty g2-by" id="gBy">${BY.map(([l,d])=>`<button type="button" data-by="${d}" aria-pressed="${d==='ye'?g.due===gYearEnd():Math.abs(curDays-d)<4}">${l}</button>`).join('')}<input class="inp" type="date" id="gD" value="${esc(g.due)}"></div>
    <details class="g2-more" ${w.ob||w.p?'open':''}><summary>If–then plan</summary>
      <input class="inp" id="gIf" value="${esc(w.ob||'')}" placeholder="If… (what’s most likely to stop you)"><input class="inp" id="gThen" value="${esc(w.p||'')}" placeholder="Then I will…"></details>
    <button type="button" class="btn p g2-save" id="gSave">${ex?'Save':'Set goal'}</button>
    ${ex?`<div class="g2-acts">${ex.status==='active'?'<button type="button" class="btn" data-gst="done">Mark achieved</button><button type="button" class="btn" data-gst="paused">Pause</button>':'<button type="button" class="btn" data-gst="active">Make active</button>'}<button type="button" class="btn d" id="gDel">Delete</button></div>`:''}</div>`);
  let T=ty;const sb=$('sheetBody');
  const fill=()=>{const src=$('gS').value;$('gK').hidden=src!=='e1rm';$('gU').disabled=src!=='man';if(src!=='man')$('gU').value=gUnit({src});
    if(src==='man'||(ex&&src===ex.src))return;const s=gSeries({src,key:$('gK').value});if(s.length)$('gSt').value=Math.round(s[s.length-1][1]*10)/10};
  sb.onchange=e=>{if(e.target.id==='gS'||e.target.id==='gK')fill();if(e.target.id==='gD')sb.querySelectorAll('#gBy [data-by]').forEach(b=>b.setAttribute('aria-pressed','false'))};
  if(!ex)fill();
  sb.onclick=e=>{const t=e.target.closest('[data-ty]');if(t){T=t.dataset.ty;sb.querySelectorAll('#gTy [data-ty]').forEach(b=>b.setAttribute('aria-pressed',b===t));$('gNum').hidden=T!=='num';$('gMs').hidden=T!=='ms';return}
    const b=e.target.closest('[data-by]');if(b){sb.querySelectorAll('#gBy [data-by]').forEach(x=>x.setAttribute('aria-pressed',x===b));$('gD').value=b.dataset.by==='ye'?gYearEnd():addDays(ex?g.from:DAYK,+b.dataset.by);return}
    const st=e.target.closest('[data-gst]');if(st){
      const o=GOALS.goals.find(x=>x.id===g.id);
      /* resuming a paused goal restarts its pace line from today (and, for a number, from where it stands now) so the pause doesn't count as falling behind */
      if(o.status==='paused'&&st.dataset.gst==='active'){if(o.src!=='ms'&&o.src!=='bin'){const n=gState(o).now;if(isFinite(n))o.start=n}o.from=DAYK}
      o.status=st.dataset.gst;if(o.status==='done')o.doneAt=DAYK;goalsSave();closeSheet();renderGoals();return}
    const del=e.target.closest('#gDel');if(del){if(!del.dataset.arm){del.dataset.arm=1;del.textContent='Tap again to delete';return}GOALS.goals=GOALS.goals.filter(x=>x.id!==g.id);goalsSave();closeSheet();renderGoals();return}
    if(!e.target.closest('#gSave'))return;
    const name=$('gN').value.trim();if(!name){$('gN').focus();return}
    const due=$('gD').value||gYearEnd();
    g.name=name;g.due=due<=g.from?addDays(g.from,7):due;g.woop={...(g.woop||{}),ob:$('gIf').value.trim(),p:$('gThen').value.trim()};
    if(T==='ms'){const old=g.ms||[];const ms=$('gMs').value.split('\n').map(x=>x.trim()).filter(Boolean).map(t=>old.find(m=>m.t===t)||{t,done:false});if(!ms.length){$('gMs').focus();return}g.src='ms';g.ms=ms;g.start=0;g.target=ms.length}
    else if(T==='bin'){g.src='bin';g.start=0;g.target=1}
    else{if($('gT').value===''){$('gT').focus();return}const src=$('gS').value;g.src=src;g.key=src==='e1rm'?$('gK').value:'';g.start=+$('gSt').value||0;g.target=+$('gT').value;if(src==='man')g.unit=$('gU').value.trim()}
    g.area=G_AREA_OF[g.src]||g.area||'Other';g.color=G_COLS[g.area];
    const i=GOALS.goals.findIndex(x=>x.id===g.id);if(i>=0)GOALS.goals[i]=g;else GOALS.goals.push(g);goalsSave();closeSheet();renderGoals()};
  if(!ex)setTimeout(()=>$('gN')&&$('gN').focus(),80)}

/* Week: each linked target shows which goal it feeds */
function goalChip(key){if(!goalsLoaded)return '';const g=gActive().find(x=>(x.targets||[]).includes(key));return g?`<span class="nx-pill" style="margin-left:6px;font-size:10.5px;padding:1px 7px;vertical-align:1px;background:${(g.color||NXC.pink)}22;color:${g.color||NXC.pink}">${esc(g.name.length>22?g.name.slice(0,21)+'…':g.name)}</span>`:''}

/* ---------- Trends: slow numbers, this month vs last ---------- */
function tMonth(s,off){const d=new Date(DAYK+'T12:00');d.setDate(1);d.setMonth(d.getMonth()-off);const a=ymd(d).slice(0,7);return s.filter(p=>p[0].slice(0,7)===a)}
function tTile(lab,s,{unit='',mode='last',good='up',col=NXC.pink,dec=1,fmt}={}){
  const cur=tMonth(s,0),prev=tMonth(s,1);const val=a=>!a.length?null:mode==='avg'?nxAvg(a.map(p=>p[1])):mode==='sum'?a.reduce((x,p)=>x+p[1],0):a[a.length-1][1];
  const v=val(cur)??(s.length?s[s.length-1][1]:null),pv=val(prev);if(v==null)return {html:'',up:null};const d=pv!=null?v-pv:null;const up=d==null?null:(good==='up'?d>=0:d<=0);
  const f=fmt||(x=>Math.abs(x)>=100?Math.round(x).toLocaleString('en-GB'):x.toFixed(dec));
  return {up,html:`<div class="nx-tile"><span>${lab}</span><b class="num">${f(v)}${unit?`<small> ${unit}</small>`:''}</b><em class="${up==null?'':up?'nx-up':'nx-dn'}">${d==null?'this month':(d>0?'▲ ':d<0?'▼ ':'')+f(Math.abs(d))+' vs last month'}</em><div style="margin-top:6px">${nxSpark(s.filter(p=>p[0]>=addDays(DAYK,-90)).map(p=>p[1]),{w:150,h:34,col,sw:1.8})}</div></div>`}}
async function renderTrends(el){const lifts=gLifts().slice(0,2);
  const wk=s=>{const m={};s.forEach(([d,v])=>{const k=addDays(d,-(((new Date(d+'T12:00').getDay()||7))-1));m[k]=(m[k]||0)+v});return Object.keys(m).sort().map(k=>[k,m[k]])};
  const groups=[['Body',[tTile('Weight trend',GD.wt||[],{unit:'kg',good:(gActive().find(g=>g.src==='weight')||{}).target>((gActive().find(g=>g.src==='weight')||{}).start)?'up':'down'}),tTile('Waist',GD.waist||[],{unit:'cm',good:'down'})]],
    ['Strength e1RM',lifts.map(l=>tTile(l.n,l.s,{unit:'kg',col:NXC.cyan,dec:0}))],
    ['Sleep and mind',[tTile('Sleep score',GD.sleep||[],{mode:'avg',col:'#7d7aff',dec:0,unit:'avg'}),tTile('Mood',GD.mood||[],{mode:'avg',col:NXC.green,unit:'/ 10'}),tTile('Screen time',GD.screen||[],{mode:'avg',good:'down',col:NXC.orange,unit:'h / day'}),tTile('Deep work',wk(GD.focus||[]),{mode:'avg',col:NXC.yellow,unit:'h / week'})]],
    ['Career',[tTile('Applications',GD.apps||[],{col:NXC.purple,dec:0,unit:'sent'}),tTile('LeetCode',GD.leet||[],{col:NXC.purple,dec:0,unit:'solved'})]]];
  if(typeof M!=='undefined'&&M.inc&&+M.inc.take)groups.push(['Money',[{up:null,html:`<div class="nx-tile"><span>Planned savings rate</span><b class="num">${Math.round((+M.save||0)/(+M.inc.take)*100)}<small> %</small></b><em>of take-home, from Money</em></div>`}]]);
  const areas=groups.map(([n,ts])=>{const u=ts.filter(t=>t.up!=null);return [n,u.length?u.filter(t=>t.up).length>=u.length/2:null]}).filter(a=>a[1]!=null);
  const mName=new Date(DAYK+'T12:00').toLocaleDateString('en-GB',{month:'long'}),pName=(()=>{const d=new Date(DAYK+'T12:00');d.setDate(1);d.setMonth(d.getMonth()-1);return d.toLocaleDateString('en-GB',{month:'long'})})();
  let h=`<div class="nx"><div class="nx-card" style="padding:14px 16px"><div class="nx-split"><span class="nx-t2">${mName} vs ${pName}</span>${areas.length?`<span class="nx-pill ${areas.filter(a=>a[1]).length>=areas.length/2?'nx-ok':'nx-mid2'}">${areas.filter(a=>a[1]).length} of ${areas.length} areas up</span>`:''}</div>
    ${areas.length?`<div style="display:flex;gap:6px;margin-top:12px">${areas.map(([n,u])=>`<div style="flex:1;text-align:center;min-width:0"><div style="height:6px;border-radius:3px;background:${u?NXC.green:NXC.red}"></div><div class="nx-xs" style="margin-top:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(n.split(' ')[0])}</div></div>`).join('')}</div>`:'<div class="nx-s" style="margin-top:6px">Not enough data yet.</div>'}</div>`;
  groups.forEach(([n,ts])=>{const t=ts.filter(x=>x.html);if(!t.length)return;h+=`<div class="nx-sec">${n}</div><div class="nx-grid2">${t.map(x=>x.html).join('')}</div>`});
  h+=`<div class="nx-note">Slow-moving numbers only</div></div>`;el.innerHTML=h;el.onclick=null}

/* ---------- monthly review (last Sunday of the month, 19:00) ---------- */
function lastSunday(dk){const d=new Date(dk+'T12:00');d.setMonth(d.getMonth()+1,0);while(d.getDay()!==0)d.setDate(d.getDate()-1);return ymd(d)}
let REVIEW=null;
function reviewDueOn(dk){return dk===lastSunday(dk)&&!(REVIEW&&REVIEW.m===dk.slice(0,7)&&REVIEW.done)}
load('review/m-'+DAYK.slice(0,7)).then(d=>{REVIEW=d?{m:DAYK.slice(0,7),...d}:null;renderWeekChange()}).catch(()=>{});
async function goalReview(el){const mon=DAYK.slice(0,7);let R0=(await load('review/m-'+mon))||{};REVIEW={m:mon,...R0};
  const prevM=(()=>{const d=new Date(DAYK+'T12:00');d.setDate(1);d.setMonth(d.getMonth()-1);return ymd(d).slice(0,7)})();const P0=(await load('review/m-'+prevM))||null;
  const act=gActive(),st=act.map(g=>[g,gState(g)]);const ls=lastSunday(DAYK),mName=new Date(DAYK+'T12:00').toLocaleDateString('en-GB',{month:'long'});
  /* three lines written from the data */
  const lines=[];const lifts=gLifts().slice(0,3).map(l=>{const c=tMonth(l.s,0),p=tMonth(l.s,1);return c.length&&p.length?[l.n,Math.max(...c.map(x=>x[1]))-Math.max(...p.map(x=>x[1]))]:null}).filter(Boolean).sort((a,b)=>b[1]-a[1]);
  const ahead=st.filter(([,s])=>s.status==='Ahead'||s.status==='Done').map(([g])=>g.name),behind=st.filter(([,s])=>s.status==='Behind');
  if(lifts.length&&lifts[0][1]>0)lines.push(['nx-ok','Win',`${lifts[0][0]} e1RM up ${Math.round(lifts[0][1])} kg on last month.`]);else if(ahead.length)lines.push(['nx-ok','Win',`${ahead[0]} is ahead of pace.`]);
  if(behind.length){const [g,s]=behind[0];lines.push(['nx-bad','Slip',`${g.name} is behind pace${s.need!=null&&g.src!=='ms'?`, needs ${nxSign(s.need,Math.abs(s.need)<10?1:0)} ${gUnit(g)} a week from here`:''}.`])}
  if(typeof moodData==='function'&&typeof moodEffects==='function'){try{if(!MI)MI=await moodData();const ef=moodEffects(MI).filter(x=>x.d>0)[0];if(ef)lines.push(['nx-cy','Pattern',`Your best days followed: ${ef.l.toLowerCase()} (${nxSign(ef.d)} mood).`])}catch(e){}}
  if(P0&&P0.change)lines.push(['','Last month',`Your one change was: ${P0.change}${P0.kept!=null?(P0.kept?' kept':' not kept'):''}`]);
  const R1=REVIEW;
  el.innerHTML=`<div class="nx"><div class="nx-card" style="background:radial-gradient(120% 100% at 0% 0%,rgba(255,42,109,.16),transparent 60%),rgba(255,255,255,.045)">
    <div class="nx-xs" style="text-transform:uppercase;letter-spacing:.06em;font-weight:600">Monthly review ${nxDate(ls)}</div><div class="nx-t1" style="font-size:22px;margin-top:4px">${mName}</div>
    <div class="nx-s" style="margin-top:4px">${R1.done?'Done for this month. You can still edit it.':DAYK<ls?`Opens properly on ${nxDate(ls)}, but you can fill it in any time. About 15 minutes.`:'About 15 minutes. The numbers are filled in, you answer three questions.'}</div></div>
  ${st.length?`<div class="nx-card"><div class="nx-h"><span>Goals this month</span><em>pace</em></div><div class="nx-rows">${st.map(([g,s])=>`<div class="nx-row"><span>${esc(g.name)}</span><span class="nx-pill ${gPill(s.status)}">${s.status}</span></div>`).join('')}</div></div>`:''}
  ${lines.length?`<div class="nx-card"><div class="nx-h"><span>What the data says</span></div><div style="display:grid;gap:12px">${lines.map(([c,l,t])=>`<div style="display:flex;gap:12px"><span class="nx-pill ${c}" style="height:fit-content;min-width:64px;justify-content:center">${l}</span><span style="font-size:13.5px;color:#d1d1d6">${esc(t)}</span></div>`).join('')}</div></div>`:''}
  ${P0&&P0.change&&P0.kept==null?`<div class="nx-card"><div class="nx-split"><span class="nx-t2">Did you keep last month's change?</span></div><div class="nx-s" style="margin:6px 0 10px">${esc(P0.change)}</div><div class="nx-btns"><button type="button" class="nx-btn2" data-rkept="1">Kept it</button><button type="button" class="nx-btn2" data-rkept="0">Didn't</button></div></div>`:''}
  <div class="nx-field"><label for="rQ1">What worked?</label><textarea class="nx-inp" id="rQ1" rows="3">${esc(R1.q1||'')}</textarea></div>
  <div class="nx-field"><label for="rQ2">What didn't?</label><textarea class="nx-inp" id="rQ2" rows="3">${esc(R1.q2||'')}</textarea></div>
  <div class="nx-field"><label for="rCh">One change for next month</label><textarea class="nx-inp" id="rCh" rows="2" placeholder="One specific change beats several vague ones">${esc(R1.change||'')}</textarea></div>
  ${act.length?`<div class="nx-field"><label for="rG">It serves</label><select class="nx-inp" id="rG"><option value="">no goal in particular</option>${act.map(g=>`<option value="${g.id}" ${R1.goal===g.id?'selected':''}>${esc(g.name)}</option>`).join('')}</select></div>`:''}
  <div class="nx-card" style="padding:12px 14px;display:flex;align-items:center;gap:12px"><span class="nx-pill nx-pk">Becomes</span><span class="nx-s" style="color:#d1d1d6"></span></div>
  <button type="button" class="nx-btnp" id="rDone">${R1.done?'Save changes':'Finish review'}</button></div>`;
  const persist=()=>{REVIEW={...REVIEW,q1:$('rQ1').value,q2:$('rQ2').value,change:$('rCh').value.trim(),goal:$('rG')?$('rG').value:'',at:new Date().toISOString()};const {m,...doc}=REVIEW;save('review/m-'+mon,doc)};
  el.oninput=e=>{if(e.target.matches('textarea,select')){clearTimeout(el._t);el._t=setTimeout(persist,700)}};el.onchange=persist;
  el.onclick=async e=>{const k=e.target.closest('[data-rkept]');if(k&&P0){P0.kept=k.dataset.rkept==='1';save('review/m-'+prevM,P0);goalReview(el);return}
    if(e.target.closest('#rDone')){persist();REVIEW.done=true;REVIEW.snap={goals:st.map(([g,s])=>({id:g.id,n:g.name,st:s.status,pct:Math.round(s.pct*100)}))};const {m,...doc}=REVIEW;save('review/m-'+mon,doc,true);
      if(typeof pushCancel==='function')pushCancel('rev:'+ls);if(typeof burstEl==='function')burstEl(e.target.closest('#rDone'),60,true);goalReview(el);renderWeekChange()}}}
/* Week: this month's one change sits at the top (it comes from last month's review) */
async function renderWeekChange(){const el=$('weekChange');if(!el)return;try{const prevM=(()=>{const d=new Date(DAYK+'T12:00');d.setDate(1);d.setMonth(d.getMonth()-1);return ymd(d).slice(0,7)})();
  const P0=await load('review/m-'+prevM);if(!P0||!P0.change){el.innerHTML='';return}await goalsLoad();const g=GOALS.goals.find(x=>x.id===P0.goal);
  el.innerHTML=`<div class="nx" style="padding:0"><div class="nx-card" style="display:flex;gap:12px;align-items:flex-start;background:radial-gradient(120% 120% at 0% 0%,rgba(255,42,109,.14),transparent 60%),rgba(255,255,255,.045)"><span class="nx-pill nx-pk" style="flex:none">This month</span><div style="min-width:0"><div class="nx-t2">${esc(P0.change)}</div><div class="nx-xs" style="margin-top:3px">Your one change from the ${new Date(prevM+'-15T12:00').toLocaleDateString('en-GB',{month:'long'})} review${g?' for '+esc(g.name):''}</div></div></div></div>`}catch(e){nxErr(e,'week')}}
nxCmd('new goal','goals',()=>{go('goals');setGoalV('goals').then(()=>goalEdit(null))});
nxCmd('monthly review','goals',()=>{go('goals');setGoalV('review')});
nxCmd('trends','goals',()=>{go('goals');setGoalV('trends')});
