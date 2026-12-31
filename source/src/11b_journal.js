/* ================= JOURNAL (typing + Apple Pencil) ================= */
const PAGE_W=1000,PAGE_H=1400;
const MOODS=[...Array(10)].map((_,i)=>[String(i+1),String(i+1)]);
const MOODC=['#f50a0a','#f52d0a','#f5510a','#f5740a','#f5970a','#f5be0a','#edf50a','#9ff50a','#49f50a','#09e126'];const moodI=v=>`<i class="mood" style="background:${MOODC[Math.max(0,Math.min(9,Math.round(+v||1)-1))]||'#777'}"></i>`;
const PROMPTS=[['review','Review',"Review\nWhat went well: \nWhat didn't: \nWhat I learned: \nWhat I'll do differently: "]];
const JPI={recap:'<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',grat:'<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',review:'<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',unload:'<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',ask:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.9"/><path d="M12 17.2v.3"/>',tmrw:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'};
const jpBtn=(k,l,c)=>`<button class="jpb${c?' '+c:''}" type="button" data-pr="${k}"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${JPI[k]}</svg><span>${l}</span></button>`;
let JDATE=null,JE=null,JLIST=[],jSaveT=null,jLoaded=false;
const jpath=d=>'journal/e-'+d;
async function loadJournal(){
  if(!JDATE)JDATE=DAYK;
  const rows=await listDocs('journal/e-');JLIST=rows.map(r=>r.data).filter(Boolean).sort((a,b)=>a.date<b.date?1:-1);
  await openEntry(JDATE);jLoaded=true;
}
watchPrefix('journal/e-',(evt,path,data)=>{const d=path.slice(10);JLIST=JLIST.filter(x=>x.date!==d);if(evt!=='DELETE'&&data)JLIST.push(data);JLIST.sort((a,b)=>a.date<b.date?1:-1);
  if(cur==='journal'){renderJList();if(d===JDATE&&data&&!jDirty){JE=data;renderJEditor(true)}}if(d===JDATE&&data&&jDirty)return false});
let jDirty=false;
async function openEntry(d){flushJ();JDATE=d;const [e,md]=await Promise.all([load(jpath(d)),load('mood/d-'+d).catch(()=>null)]);if(d!==JDATE)return;if(jSaveT&&JE&&JE.date===d){renderJList();return}flushJ();JE=e||{date:d,text:'',mood:null,tags:[],ink:{h:PAGE_H,strokes:[]}};
  const xs=((md&&md.in)||[]);if(JE.mood==null&&typeof moodV==='function'){const m=xs.map(moodV).filter(v=>v!=null);if(m.length)JE.mood=r10(m.reduce((a,v)=>a+v,0)/m.length)}
  if(JE.energy==null&&typeof eV==='function'){const n=xs.map(eV).filter(v=>v!=null);if(n.length)JE.energy=r10(n.reduce((a,v)=>a+v,0)/n.length)}if(!JE.ink)JE.ink={h:PAGE_H,strokes:[]};if(typeof JL!=='undefined')JL.reset();renderJList();renderJEditor()}
const jEmpty=e=>!String(e.text||'').trim()&&e.mood==null&&e.energy==null&&!(e.tags||[]).length&&!((e.ink&&e.ink.strokes)||[]).some(k=>k&&(k.tool||k.t)!=='eraser'&&(k.pts||k.p||k.points||[1]).length);
let jTypedAt=0;
function saveJ(){jDirty=true;jTypedAt=Date.now();clearTimeout(jSaveT);$('jSaved').textContent='…';jSaveT=setTimeout(jCommit,700)}
function jCommit(){clearTimeout(jSaveT);jSaveT=null;JE.updatedAt=new Date().toISOString();const empty=jEmpty(JE);
  if(empty)removeDoc(jpath(JE.date));else save(jpath(JE.date),JE,true);
  JLIST=JLIST.filter(x=>x.date!==JE.date);if(!empty)JLIST.push(clone(JE));JLIST.sort((a,b)=>a.date<b.date?1:-1);renderJList();$('jSaved').textContent='saved';jDirty=false;if(!empty&&JE.date===DAYK&&String(JE.text||'').trim().length>20&&typeof autoTick==='function')autoTick(/^journal$/i)}
function renderJList(){
  const q=norm($('jQ').value);
  const days=new Set(JLIST.map(e=>e.date));
  const items=JLIST.filter(e=>!q||norm(e.text).includes(q)||(e.tags||[]).some(t=>norm(t).includes(q)));
  $('jList').innerHTML=(days.has(DAYK)||q?'':`<button type="button" class="jitem${JDATE===DAYK?' on':''}" data-jd="${DAYK}"><span class="jd">${esc(nice(DAYK))}</span></button>`)+
    items.map(e=>`<button type="button" class="jitem${e.date===JDATE?' on':''}" data-jd="${e.date}"><span class="jd">${esc(nice(e.date))}${e.mood!=null?`${moodI(e.mood)}`:''}${e.ink&&e.ink.strokes&&e.ink.strokes.length?'<span class="dim"> ✎</span>':''}</span></button>`).join('')||'<div class="dim" style="font-size:12px;padding:8px">Nothing found.</div>';
  const streak=(()=>{let n=0;const d=new Date(logical());for(;;){if(days.has(ymd(d))){n++;d.setDate(d.getDate()-1)}else if(ymd(d)===DAYK){d.setDate(d.getDate()-1)}else break}return n})();
  $('jStreak').textContent=`${JLIST.length} entries ${streak} day streak`;
}
$('jQ').oninput=renderJList;
$('jList').onclick=e=>{const b=e.target.closest('[data-jd]');if(b){flushJ();openEntry(b.dataset.jd);if(innerWidth<900)$('jEditor').scrollIntoView({behavior:FX?'smooth':'auto'})}};
/* save now if anything is waiting: before another day opens, and when the app is closed or put away */
function flushJ(){if(jSaveT)jCommit()}
/* a new day: move on from "today", unless words went in within the last two minutes */
function jNewDay(old){if(JDATE!==old)return;if(Date.now()-jTypedAt<12e4){setTimeout(()=>jNewDay(old),12e4);return}if(jLoaded)openEntry(DAYK).catch(e=>nxErr(e,'journal'));else JDATE=DAYK}
function renderJEditor(keepScroll){
  $('jDate').textContent=new Date(JDATE+'T12:00').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'});
  const jrow=(l,v,id,attr,clr,first)=>`<div class="nx-split jml"${first?'':' style="margin-top:14px"'}><span>${l}</span>${v!=null?`<button type="button" class="mood10x" ${clr}="1" aria-label="Clear ${l.toLowerCase()}">✕</button>`:''}</div><div class="mood10"><b class="num${v!=null?'':' off'}" id="${id}V">${v!=null?(+v).toFixed(1):'–'}<small>/10</small></b><input type="range" min="1" max="10" step="0.1" value="${v!=null?v:5.5}" id="${id}" ${attr} aria-label="${l}, 1 to 10"></div>`;
  $('jMood').innerHTML=jrow('Mood',JE.mood,'jMoodR','','data-mclr',1)+jrow('Energy',JE.energy,'jEnR','data-jen','data-eclr',0);
  $('jTags').innerHTML=(JE.tags||[]).map((t,i)=>`<span class="jtag">#${esc(t)}<button type="button" data-rmtag="${i}" aria-label="Remove tag">✕</button></span>`).join('')+`<input class="jtagin" id="jTagIn" placeholder="+ tag" aria-label="Add tag">`;
  $('jText').value=JE.text||'';autoGrow();
  $('jWords').textContent=((JE.text||'').trim().match(/\S+/g)||[]).length+' words';
  $('jSaved').textContent=JE.updatedAt?'saved '+ago(JE.updatedAt):'';
  JL.refresh();JL.size();
}
$('jPrev').onclick=()=>{flushJ();openEntry(addDays(JDATE,-1))};
$('jNext').onclick=()=>{flushJ();openEntry(addDays(JDATE,1))};
$('jToday').onclick=()=>{flushJ();openEntry(DAYK)};
const jMoodSave=()=>{JE.updatedAt=new Date().toISOString();saveJ();if(typeof moodFromJournal==='function')moodFromJournal(JE)};
$('jMood').onclick=e=>{if(e.target.closest('[data-mclr]')){JE.mood=null;jMoodSave();renderJEditor()}if(e.target.closest('[data-eclr]')){JE.energy=null;jMoodSave();renderJEditor()}};
$('jMood').oninput=e=>{if(e.target.matches('#jMoodR,#jEnR')){const b=$(e.target.id+'V');b.classList.remove('off');b.innerHTML=(+e.target.value).toFixed(1)+'<small>/10</small>'}};
$('jMood').onchange=e=>{if(e.target.matches('[data-jen]')){const had=JE.energy!=null;JE.energy=r10(e.target.value);jMoodSave();if(!had)renderJEditor();return}if(e.target.id!=='jMoodR')return;const had=JE.mood!=null;JE.mood=Math.round(+e.target.value*10)/10;jMoodSave();if(!had)renderJEditor()};
$('jTags').onclick=e=>{const b=e.target.closest('[data-rmtag]');if(b){JE.tags.splice(+b.dataset.rmtag,1);saveJ();renderJEditor()}};
$('jTags').onkeydown=e=>{if(e.target.id!=='jTagIn')return;if(e.key==='Enter'||e.key===','){e.preventDefault();const v=e.target.value.trim().replace(/^#/,'');if(v){JE.tags=[...(JE.tags||[]),v];saveJ();renderJEditor();$('jTagIn').focus()}}};
/* the ruled page runs to the bottom of the screen (or of fullscreen), then grows with the text */
function jPageMin(t){const r=t.getBoundingClientRect();if(!r.height&&!t.offsetHeight)return 260;const k=r.height/(t.offsetHeight||1)||1,fs=t.closest('.inkfull');let room;
  if(fs){const f=fs.getBoundingClientRect();room=f.height-(r.top-f.top+fs.scrollTop*k)}
  else{const nb=$('bnav'),nr=nb&&nb.getBoundingClientRect(),bot=nr&&nr.height&&getComputedStyle(nb).position==='fixed'?nr.top:innerHeight;room=bot-(r.top+scrollY)}
  if(room<300)room=(fs?fs.getBoundingClientRect().height:innerHeight)-140;return Math.max(260,Math.floor((room-16)/k))}
function autoGrow(){const t=$('jText');if(!t)return;t.style.height='auto';t.style.height=Math.max(jPageMin(t),t.scrollHeight)+'px'}
addEventListener('resize',()=>{if(cur==='journal')autoGrow()});
$('jText').oninput=()=>{JE.text=$('jText').value;autoGrow();$('jWords').textContent=((JE.text||'').trim().match(/\S+/g)||[]).length+' words';saveJ()};
$('jPrompts').innerHTML=jpBtn('recap','Day recap','pr')+jpBtn('ask','Prompt')+PROMPTS.map(([k,l])=>jpBtn(k,l)).join('');
$('jDel').onclick=function(){if(!this.dataset.arm){this.dataset.arm=1;this.classList.add('arm');this.insertAdjacentHTML('beforeend','<span>Delete?</span>');clearTimeout(this._t);this._t=setTimeout(()=>{delete this.dataset.arm;this.classList.remove('arm');const x=this.querySelector('span');x&&x.remove()},3000);return}
  clearTimeout(this._t);clearTimeout(jSaveT);jSaveT=null;jDirty=false;delete this.dataset.arm;this.classList.remove('arm');const x=this.querySelector('span');x&&x.remove();
  const d=JDATE;removeDoc(jpath(d));if(typeof moodFromJournal==='function')moodFromJournal({date:d});JLIST=JLIST.filter(e=>e.date!==d);JE={date:d,text:'',mood:null,tags:[],ink:{h:PAGE_H,strokes:[]}};if(typeof JL!=='undefined')JL.reset();renderJList();renderJEditor();$('jSaved').textContent='deleted'};
$('jPrompts').onclick=e=>{const b=e.target.closest('[data-pr]');if(!b)return;if(b.dataset.pr==='recap'){jInsertRecap(b);return}if(b.dataset.pr==='ask'){jPrompt().then(q=>{JE.text=(JE.text?JE.text.replace(/\s*$/,'')+'\n\n':'')+q+'\n';renderJEditor();const t=$('jText');t.focus();t.setSelectionRange(t.value.length,t.value.length);saveJ()}).catch(er=>nxErr(er,'prompt'));return}const p=PROMPTS.find(x=>x[0]===b.dataset.pr)[2];JE.text=(JE.text?JE.text.replace(/\s*$/,'')+'\n\n':'')+p;renderJEditor();const t=$('jText');t.focus();t.setSelectionRange(t.value.length,t.value.length);saveJ()};

/* --- handwriting: drawn straight over the typed page (shared layer in 11a) --- */
const JL=inkLayer({host:$('jPage'),canvas:$('jCanvas'),bar:$('jTools'),full:$('jEditor'),paper:false,get:()=>JE&&JE.ink||null,make:()=>{if(!JE.ink)JE.ink={h:IH,strokes:[]};return JE.ink},changed:saveJ});

/* ---- day recap: pull what the app already knows about a day ---- */
async function jRecap(d){
  const L=[],R=n=>Math.round(n||0),K=n=>R(n).toLocaleString('en-GB');
  const P=(l,v)=>L.push(l.padEnd(8)+v),S=v=>L.push(' '.repeat(8)+v);
  const cut=(x,n)=>{x=String(x||'').trim();return x.length>n?x.slice(0,n-1)+'…':x};
  const hm=x=>x?Math.floor(x/60)+'h'+String(x%60).padStart(2,'0'):'';
  try{
    const f=await load('food/d-'+d);
    if(f&&f.m){const ML=[['b','breakfast'],['l','lunch'],['d','dinner'],['s','snacks']];
      const all=ML.reduce((a,[k])=>a.concat(f.m[k]||[]),[]);
      if(all.length){const t=typeof fSum==='function'?fSum(all):null;
        P('food',t?K(t.kcal)+' kcal P'+R(t.p)+' C'+R(t.c)+' F'+R(t.f):all.length+' items');
        ML.forEach(([k,lab])=>{const its=(f.m[k]||[]).map(x=>cut(x.n,26)).filter(Boolean);if(!its.length)return;
          const c={};its.forEach(n=>c[n]=(c[n]||0)+1);
          S(lab+' '+Object.entries(c).map(([n,q])=>q>1?n+' ×'+q:n).join(', '))})}
      const ex=(f.ex||[]).reduce((n,e)=>n+(+e.k||0),0);if(ex)P('burn',K(ex)+' kcal');
      if(f.w)P('weight',f.w+' kg')}
  }catch(e){}
  try{
    const s2=await load('sleep/w-'+d);
    if(s2&&(s2.asleep||s2.start)){
      P('sleep',[hm(s2.asleep)||'logged',s2.deep&&'deep '+hm(s2.deep),s2.rem&&'REM '+hm(s2.rem)].filter(Boolean).join(' '));
      if(s2.mood)S('felt '+(s2.ms===10?s2.mood:s2.mood*2)+'/10')}
  }catch(e){}
  try{
    await loadExDb();let ws=(typeof WORKOUTS!=='undefined'&&WORKOUTS.length)?WORKOUTS:(await listDocs('gym/w-')).map(r=>r.data).filter(Boolean);
    ws.filter(w=>w&&w.date===d).forEach(w=>{
      const st=(w.nsets!=null)?{vol:w.vol,n:w.nsets}:(typeof stats==='function'?stats(w):{vol:0,n:0});
      P(isCardioW(w)?'cardio':'gym',[w.name||'session',(st.n||0)+' sets',st.vol&&K(st.vol)+' kg vol'].filter(Boolean).join(' '));
      (w.ex||[]).forEach(x=>{const ds=(x.sets||[]).filter(s3=>s3.done!==false&&s3.t!=='w');if(!ds.length)return;
        const b=ds.slice().sort((a,c)=>((+c.kg||0)*(+c.r||0))-((+a.kg||0)*(+a.r||0)))[0];
        S(cut(x.n,24)+' '+ds.length+'×'+[(+b.kg)&&b.kg+'kg',(+b.r)&&b.r].filter(Boolean).join('×'))});
      (w.prs||[]).forEach(x=>S('PR '+(typeof x==='string'?x:(x.n||'')+' '+(x.kg||'')+'kg×'+(x.r||''))))})
  }catch(e){}
  try{
    const t=await load('tasks/all');const done=((t&&t.list)||[]).filter(x=>x.done&&String(x.done).slice(0,10)===d);
    if(done.length){P('tasks',done.length+' done');done.forEach(x=>S('✓ '+cut(x.t,34)))}
  }catch(e){}
  try{
    const hl=await load('habits/log'),hx=await load('habits/list');
    const day=(hl&&hl.d&&hl.d[d])||{};
    const nm={};const HL=(hx&&hx.list)||(Array.isArray(hx)?hx:[]);HL.forEach(h=>{nm[h.id]=h.n||h.name});
    const hit=Object.keys(day).filter(k=>day[k]).map(k=>nm[k]||k);
    if(hit.length){P('habits',hit.length+' hit');S(hit.join(', '))}
  }catch(e){}
  try{
    const dd=d===DAYK&&typeof DAY!=='undefined'?DAY:await load('days/d-'+d);
    if(dd&&dd.total){P('plan',(dd.n!=null?dd.nd+'/'+dd.n:dd.done+'/'+dd.total)+' ticked '+R(dd.done/dd.total*100)+'%');if(dd.water)S('water '+dd.water)}
  }catch(e){}
  try{
    const fo=await load('tools/focus');const fs=((fo&&fo.sessions)||[]).filter(x=>x.d===d);
    if(fs.length){P('focus',hm(fs.reduce((a,x)=>a+(+x.min||0),0))+' deep work '+fs.length+' block'+(fs.length>1?'s':''));
      const tk=[...new Set(fs.map(x=>cut(x.task,30)).filter(Boolean))];if(tk.length)S(tk.join(', '))}
  }catch(e){}
  try{
    const bk=d===DAYK&&typeof BRICK!=='undefined'&&brickLoaded?BRICK:await load('tools/brick');const bs=((bk&&bk.sessions)||[]).filter(x=>x.d===d);
    if(bs.length){const br=bs.filter(x=>x.broke).length;P('brick',hm(bs.reduce((a,x)=>a+(+x.min||0),0))+' bricked '+bs.length+' session'+(bs.length>1?'s':'')+(br?' '+br+' ended early':''))}
  }catch(e){}
  try{
    const h=await load('health/d-'+d)||{};
    if(h.screentime!=null)P('screen',hm(R(h.screentime/60))+' screen time');
    const hv=[h.hrv&&'HRV '+R(h.hrv)+' ms',h.rhr&&'RHR '+R(h.rhr),h.kcal&&K(h.kcal)+' active kcal',h.steps&&K(h.steps)+' steps'].filter(Boolean);
    if(hv.length)P('body',hv.join(' '));
    if(typeof sRec==='function'&&typeof sleepLoaded!=='undefined'&&sleepLoaded){const rc=sRec(d);if(rc)S('recovery '+rc.v+'%')}
  }catch(e){}
  try{
    if(!L.some(x=>x.startsWith('weight'))){const wt=await load('body/wt');const w=((wt&&wt.r)||[]).filter(x=>String(x.t).slice(0,10)===d).pop();if(w)P('weight',w.kg+' kg')}
  }catch(e){}
  return L.length?L.join('\n'):'nothing logged in the app for this day yet.'}
async function jInsertRecap(btn){
  if(btn){btn.disabled=true;btn.classList.add('busy')}
  let txt='';try{txt=await jRecap(JDATE)}catch(e){txt='could not read the day.'}
  if(btn){btn.disabled=false;btn.classList.remove('busy')}
  const head='── recap '+nice(JDATE).toLowerCase()+' ──\n';
  JE.text=(JE.text?JE.text.replace(/\s*$/,'')+'\n\n':'')+head+txt+'\n────\n\n';
  renderJEditor();
  const t=$('jText');t.focus();t.setSelectionRange(t.value.length,t.value.length);saveJ()}
