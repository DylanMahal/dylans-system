/* boot clip files: the second app (body.html) has its own (vault boot2.mp4 + boot2/anim.webp, cache bootvid2/bootanim2) */
const BK=CLEAN?'2':'';
/* ================= BOOT: sign in, then load ================= */
let booted=false,loginBusy=false;
const BFX=(m,p,ok)=>{try{window.BOOTFX&&BOOTFX.step(m,p,ok)}catch(e){}};const BFXdone=m=>{try{window.BOOTFX&&BOOTFX.done(m)}catch(e){}};
function showLogin(msg){BFXdone('auth required awaiting operator');$('login').hidden=false;document.body.classList.add('locked');$('loginMsg').textContent=msg||'';setTimeout(()=>{const e=$('lEmail');if(e&&!e.value)e.focus()},50)}
function hideLogin(){$('login').hidden=true;document.body.classList.remove('locked')}
$('loginForm').onsubmit=async e=>{e.preventDefault();if(loginBusy)return;loginBusy=true;$('loginMsg').textContent='signing in…';
  try{const {data,error}=await SB.auth.signInWithPassword({email:$('lEmail').value.trim(),password:$('lPass').value});if(error)throw error;$('lPass').value='';await startApp(data.session)}
  catch(err){$('loginMsg').textContent=(err&&err.message)||'Sign-in failed.';const f=$('loginBox');f.animate&&f.animate([{transform:'translateX(-8px)'},{transform:'translateX(8px)'},{transform:'none'}],{duration:260})}
  finally{loginBusy=false}};
async function boot(){
  if(location.hash.startsWith('#wake')){setTimeout(()=>sWakeMode(),50)}
  /* let the boot video get its first frames out before the app does its heavy start-up work */
  if(window.BOOTFX&&BOOTFX.ready)await Promise.race([BOOTFX.ready,new Promise(r=>setTimeout(r,2000))]);
  const cfg=window.APP_CONFIG||{};
  if(!cfg.supabaseUrl||!window.supabase){showLogin('This copy of the app isn\'t connected to its database yet.');return}
  SB=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,storageKey:'ds-auth'}});
  SB.auth.onAuthStateChange((ev)=>{if(ev==='SIGNED_OUT'){R=null;UID=null;showLogin()}});
  BFX('supabase client up',22);
  let session=null;try{session=(await SB.auth.getSession()).data.session}catch(e){}
  if(session)BFX('session '+String(session.user.id).slice(0,8)+' verified',36);
  if(!session){showLogin();return}
  await startApp(session);
}
async function startApp(session){
  UID=session.user.id;R=true;hideLogin();setSync('busy','loading');
  /* keep the animated boot frame on this device, so the boot never depends on a video
     element being allowed to play */
  (async()=>{try{const c=await caches.open('ds-media');
    if(await c.match('bootanim'+BK))return;
    const {data}=await SB.storage.from('vault').createSignedUrl(UID+'/boot'+BK+'/anim.webp',600);
    if(!data||!data.signedUrl)return;
    const r=await fetch(data.signedUrl);if(!r.ok)return;
    await c.put('bootanim'+BK,new Response(await r.blob(),{headers:{'content-type':'image/webp'}}))
  }catch(e){}})();
  /* what the boot sequence actually did on this device, so it can be read back from
     any other one — guessing at an iPad's behaviour from a laptop does not work */
  try{const d=localStorage.getItem('ds3:bootdiag');
    if(d){localStorage.removeItem('ds3:bootdiag');
      save('diag/boot',{at:new Date().toISOString(),d:JSON.parse(d)},true)}}catch(e){}
  /* private word list: refresh it, and reload once if it changed so every label uses it */
  /* a device that has been used before opens from its own copy straight away and catches up after. A new one asks for everything together */
  const saved=['sheet/meta',...Object.values(SHEET_DOC).map(s=>'sheet/s-'+s)].every(p=>rawLS(p)!=null),docs=bootDocs();
  if(saved){docs.forEach(p=>{if(rawLS(p)!=null)BOOTC.add(p)});BOOTC.add('edits/')}
  bootAsk([...BOOTNET(),...docs].filter(p=>!BOOTC.has(p)&&!waiting(p)));
  /* with a saved copy, a document this device doesn't have is waited for a second at most: the page fills in when it comes, and until then nothing is saved over it */
  const until=new Promise(r=>setTimeout(r,1000)),wait=p=>saved?Promise.race([p,until]):p;
  const lex=async()=>{try{const lx=await load('sys/lex');if(lx&&JSON.stringify(lx)!==JSON.stringify(LEX)){LEX=lx;applyLex();
      if(!sessionStorage.getItem('ds-lex-'+JSON.stringify(lx).length)){sessionStorage.setItem('ds-lex-'+JSON.stringify(lx).length,1);safeReload()}}}catch(e){}},lexP=lex();if(!saved)await lexP;
  const edP=saved?null:loadEdits();
  caughtAt=Date.now();delOk=outboxPrep().then(()=>saved&&freshDeleted());if(!saved)await delOk;
  await (edP||loadEdits());BFX('edit queue synced',48);
  const ok=await loadGridsFromDb(true);BFX(ok?'sheets pulled stack/money/plan':'sheets: using local cache',ok?66:66,ok?undefined:false);
  $('nodata').hidden=ok||!!GMETA.at;
  await wait((async()=>{try{const [tt,np,ni]=await Promise.all([load('today/titles'),load('today/nopct'),load('push/items')]);TITLES=tt||{};NOPCT=np?{m:{},...np}:{m:{}};if(ni)NITEMS={m:{},...ni};if(booted)rebuild()}catch(e){nxErr(e,'boot')}})());
  startAgentLink().catch(e=>nxErr(e,'agent'));/* its handlers have to be there before the first catch-up */
  rebuild();booted=true;jNightTask().catch(e=>console.warn(e));const tools=loadTools();tools.catch(e=>nxErr(e,'tools'));
  let late=false;const paint=()=>{renderPend();renderStack();renderMoney();renderTargets()};await wait(Promise.all([loadStackStatus(),loadActuals()]).then(()=>{if(late)paint()}));late=true;paint();
  cur=null;go(location.hash.slice(1)||HOME,true);
  if(!dayRdy)renderToday();/* the plan doesn't have to wait for today's ticks: anything ticked early is added to them */
  BFX('ui compiled '+(cur||'today'),78);
  await wait(Promise.all([loadDay(),tools]));bodyReady();BFX('day state + tools restored',90);
  okSync();catchUp();startRealtime();loadArtImages();flushOutbox();document.addEventListener('visibilitychange',()=>{if(!document.hidden)rescueLocal()});
  BFX('realtime channel open',96);BFXdone('system ready');setTimeout(cacheBootVideo,600);setTimeout(()=>wotdShow(),1800);
  schedWidget();setInterval(()=>{if(!document.hidden)publishWidget()},10*60*1000);setTimeout(()=>{Promise.all([loadHabits(),loadTasks()]).catch(()=>{}).then(()=>{listsIn=true;if(typeof pushSync==='function')pushSync()})},4000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&typeof pushSync==='function'){NQ=null;pushSync()}});
}
/* what the first screen needs. BOOTNET is always asked for: the word list, and what has no live handler */
const bootDocs=()=>[DELP,'sheet/meta',...Object.values(SHEET_DOC).map(s=>'sheet/s-'+s),'today/titles','today/nopct','push/items','today/mig-journal','stack/status','stack/perfect','money/actuals','days/d-'+DAYK,'weeks/w-'+WK,
  'tools/focus','tools/music','tools/decks','tools/protocols','tools/protolog','tools/trackers','tools/leet','tasks/all','mood/d-'+DAYK];
const BOOTNET=()=>['sys/lex','agent/status','sync/result','people/list','people/log','people/steps','body/bp','body/wt'];
/* paths this device has seen on the server: one that is missing now was deleted somewhere else, so it is never uploaded again */
let HAD=null,hadT=null;function hadAdd(p){if(!HAD)HAD=new Set(LS.get('had')||[]);if(HAD.has(p))return;HAD.add(p);clearTimeout(hadT);hadT=setTimeout(()=>LS.set('had',[...HAD]),1000)}
/* runs before anything loads: edits left by an older version of the app that the server already has a copy of are let go, as that version did */
/* listsIn: habits and tasks have been read, so the reminders can be worked out */
let listsIn=false;
/* opened from this device's copy: ask for the list of deleted documents straight away */
async function freshDeleted(){try{const r=await KV.row(DELP);if(r&&!waiting(DELP)){onRemote('UPDATE',DELP,r.data,r.updated_at,true);clearTimeout(rqT);flushRemote()}}catch(e){}}
async function outboxPrep(){const old=lsKeys('outbox:').map(k=>k.slice(7)).filter(p=>LS.get('outbox:'+p)===2);
  for(const p of old)try{const r=await KV.row(p);if(r)dropLS('outbox:'+p);else LS.set('outbox:'+p,{t:Date.now(),v:null})}catch(e){}
  try{applyDeleted(await load(DELP))}catch(e){nxErr(e,'deleted list')}}
function flushOutbox(){try{const ks=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('ds3:outbox:'))ks.push(k.slice(11))}
  ks.forEach(p=>{if(pend[p]!=null||busy[p])return;const v=LS.get(p);if(v==null){dropLS('outbox:'+p);dropLS('base:'+p);return}pend[p]=v;remoteWrite(p)});Object.keys(pendDel).forEach(p=>removeRemote(p))}catch(e){}}
/* documents this device holds that the server has never had (saves lost before the outbox existed) are uploaded;
   anything the server already has is left alone, so newer edits made elsewhere are never overwritten */
const RESCUE_RE=/^(gym\/(w-|routines$|lib$|units$)|days\/d-|tools\/(leet|focus|brick|trackers|protocols|protolog|decks|music)$|food\/|journal\/|habits\/|tasks\/|mood\/|body\/|notes\/)/;
/* each run also leaves a per-device report (diag/rescue-<device>) of what this device holds, so a sync problem can be read from the widget */
let rescAt=0;
async function rescueLocal(){if(!R||!ONLINE||!upToDate||Date.now()-rescAt<60e3)return;rescAt=Date.now();let dev='x';try{dev=USE_DEV}catch(e){}
  const rep={at:new Date().toISOString(),uid:String(UID).slice(0,8),ua:navigator.userAgent.replace(/^.*?\(([^;)]*).*$/,'$1').slice(0,40),local:{},missing:[],up:0,app:(typeof WORKOUTS!=='undefined'?WORKOUTS.length:-1),src:typeof GYMSRC!=='undefined'?GYMSRC:''};
  try{if(!HAD)HAD=new Set(LS.get('had')||[]);const have=new Set();for(let from=0;;from+=1000){const {data,error}=await SB.from('kv').select('path').order('path').range(from,from+999);if(error)throw error;data.forEach(r=>have.add(r.path));if(data.length<1000)break}rep.server=have.size;
    const ks=[];for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('ds3:'))ks.push(k.slice(4))}rep.keys=ks.length;
    let n=0;ks.forEach(p=>{if(BIG.test(p)&&have.has(p)&&!waiting(p))dropLS(p);if(!RESCUE_RE.test(p))return;const g=p.replace(/-.*/,'');rep.local[g]=(rep.local[g]||0)+1;if(have.has(p)){hadAdd(p);return}if(waiting(p)||HAD&&HAD.has(p)||DELD.m[p])return;const v=LS.get(p);if(v==null||v===''||(typeof v==='object'&&!Object.keys(v).length))return;if(rep.missing.length<8)rep.missing.push(p);setTimeout(()=>{if(!have.has(p)&&!waiting(p))save(p,v,true)},150*n++)});rep.up=n;
  }catch(e){rep.err=String((e&&(e.message||e.code))||e).slice(0,200);syncErr('rescue',e)}
  try{await KV.set('diag/rescue-'+dev,rep)}catch(e){}}
let resumeAt=0;
async function refreshAfterResume(){if(!booted)return;dayCheck();await catchUp();flushOutbox();/* realtime keeps an open app current; only re-pull after a real break */if(Date.now()-resumeAt<30e3)return;resumeAt=Date.now();const g=await loadGridsFromDb(),e0=stab(EDITS.p);await loadEdits();if(!g&&stab(EDITS.p)!==e0)rebuild();{const k=DAYK,p='days/d-'+k,d=await load(p);if(pend[p]==null&&!busy[p])dayPut(k,d)}AGENT=await load('agent/status');agentState();const y=scrollY;if(cur==='gym'&&!typingInGym())await loadGym(true);if(typeof foodResume==='function')await foodResume().catch(()=>{});if(cur==='journal'&&jLoaded&&!jDirty){const jd=JDATE,e=await load(jpath(jd));if(e&&jd===JDATE&&!jDirty&&stab(e)!==stab(JE)&&document.activeElement!==$('jText')){JE=e;if(!JE.ink)JE.ink={h:PAGE_H,strokes:[]};renderJEditor(true)}}if(Math.abs(scrollY-y)>2)scrollTo(0,y)}
/* the app is being closed or put away: save what is still waiting on a typing pause, and send it now */
function typingFlush(){[weekFlush,mrFlush,nFlush,flushJ].forEach(f=>{try{f()}catch(e){nxErr(e,'save on close')}});flushAll()}
addEventListener('pagehide',typingFlush);document.addEventListener('visibilitychange',()=>{if(document.hidden)typingFlush()});
/* what this device holds that the account doesn't have yet (documents the app makes itself don't count) */
const unsent=()=>[...new Set([...lsKeys('outbox:').map(k=>k.slice(7)),...Object.keys(pend).filter(p=>pend[p]!=null),...Object.keys(pendDel)])].filter(p=>!PLAIN.test(p)).concat(lsKeys('gymq:'));
/* signing out clears this device, so everything waiting is sent first. If some of it can't be, it asks before losing it */
async function signOut(sure){
  if(sure!==true){typingFlush();if(R){flushOutbox();if(lsKeys('gymq:').length){if(!gymLoaded)await loadGym().catch(()=>{});gpRun()}}for(let i=0;i<40&&unsent().length;i++)await new Promise(r=>setTimeout(r,200));const n=unsent().length;
    if(n){openSheet('Not everything is saved',`<p style="margin:0 0 14px">${n===1?'One change on this device has':n+' changes on this device have'} not reached your account yet. Signing out now would lose ${n===1?'it':'them'}. Go online and wait for the label at the top to say synced.</p><div class="bigbtns"><button class="btn d" type="button" id="soGo">Sign out and lose ${n===1?'it':'them'}</button><span style="flex:1"></span><button class="btn p" type="button" id="soNo">Stay signed in</button></div>`);
      $('soNo').onclick=closeSheet;$('soGo').onclick=()=>signOut(true);return}}
  LS.off=true;try{await SB.auth.signOut()}catch(e){}
  try{Object.keys(localStorage).filter(k=>k.startsWith('ds3:')).forEach(k=>localStorage.removeItem(k))}catch(e){}
  try{if(window.caches)await caches.delete('ds-media')}catch(e){}/* private pictures and videos kept on this device */
  location.reload()}

/* widget feed: a small summary the iPhone/iPad widgets read */
let widgetT=null;function schedWidget(){clearTimeout(widgetT);widgetT=setTimeout(publishWidget,1500)}
let widgetLast='';
function publishWidget(){if(!R||!booted||!upToDate)return;if(typeof nxWidget==='function')nxWidget();if(!M.plans)return;
  const vis=visibleItems().filter(i=>i.t!==null).sort((a,b)=>a.t-b.t);
  const done=countedItems().filter(i=>DAY.ticks[i.tk]).length,total=countedItems().length,wp=pctOf(countedItems()).p;
  const w={at:new Date().toISOString(),date:DAYK,plan:planKind,pct:wp,done,total,
    items:vis.map(i=>({t:fmtM(i.t),n:i.item,d:!!DAY.ticks[i.tk],c:!!i.cmp})),water:DAY.water||0,waterTarget:(SET&&SET.water)||8,dw:DAY.dw||0,lc:typeof leetWeek==='function'?leetWeek():0,
    habits:habLoaded?hAll().filter(h=>hDue(h,DAYK)).slice(0,12).map(h=>({l:h.n,d:hDone(h,DAYK)})):[]};
  /* doses: today's plan items that match an active Stack entry; budget categories for the money widget */
  const kn=x=>norm(x).replace(/[^a-z0-9]/g,''),SN=(M.stack||[]).filter(x=>x.status!=='paused'&&x.status!=='notinplan'&&kn(x.name).length>=3).map(x=>({k:kn(x.name),dose:x.dose||''}));
  w.doses=vis.map(i=>{const k=kn(i.item),m=SN.find(x=>k.includes(x.k)||(k.length>=4&&x.k.includes(k)));return m?{t:fmtM(i.t),n:i.item,d:!!DAY.ticks[i.tk],dose:String(m.dose||'')}:null}).filter(Boolean);
  w.cats=Object.fromEntries(Object.entries(M.cats||{}).filter(([c])=>c!=='Investment & Savings'&&c!=='Stack'));
  w.money={take:+(M.inc&&M.inc.take)||0,out:+M.out||0,left:+M.left||0,spend:+M.spend||0,save:+M.save||0,cats:M.cats||{}};
  /* only write when something on it changed (stamp the time at most hourly, so the widget can tell it's fresh) */
  if(habLoaded)try{hWidget()}catch(e){}
  const sig=JSON.stringify({...w,at:0}),fresh=Date.now()-(+new Date(widgetAt||0))<36e5;if(sig===widgetLast&&fresh)return;widgetLast=sig;widgetAt=w.at;save('widget/today',w,true)}
let widgetAt=null;

/* installable app: offline cache */
if('serviceWorker' in navigator&&location.protocol==='https:'){
  const hadCtl=!!navigator.serviceWorker.controller;let reloaded=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadCtl&&!reloaded){reloaded=true;safeReload()}});
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{
    const chk=()=>{r.update().catch(()=>{});checkVersion()};document.addEventListener('visibilitychange',()=>{if(!document.hidden)chk()});setInterval(chk,10*60*1000)}).catch(()=>{}));
}
// belt and braces: if the server has a newer build than the one running, reload once
async function checkVersion(){try{const t=await (await fetch('index.html?_='+Date.now(),{cache:'no-store'})).text();const m=t.match(/APP_V="(\d+)"/);
  if(m&&window.APP_V&&m[1]!==window.APP_V&&!sessionStorage.getItem('ds-reloaded-'+m[1])){sessionStorage.setItem('ds-reloaded-'+m[1],'1');if(window.caches){const ks=await caches.keys();await Promise.all(ks.filter(k=>k!=='ds-media').map(k=>caches.delete(k)))}safeReload()}}catch(e){}}
/* never reload under the boot edit: wait until it's finished, then reload with a quick boot (no second play) */
/* an update never reloads the page under you: it waits until the app has been away for a minute */
let reloadWant=false,awayAt=0;
function safeReload(){if(document.getElementById('bootfx')){setTimeout(safeReload,700);return}if(booted&&!document.hidden){reloadWant=true;return}doReload()}
function doReload(){try{sessionStorage.setItem('ds-quickboot','1')}catch(e){}location.reload()}
document.addEventListener('visibilitychange',()=>{if(document.hidden)awayAt=Date.now();else if(reloadWant&&Date.now()-awayAt>60e3)doReload()});
if(location.protocol==='https:')setTimeout(checkVersion,1500);
boot();

/* own boot video: lives in private storage (vault/<uid>/boot.mp4); each device keeps a copy in its own cache */
async function cacheBootVideo(){try{if(!window.caches||!SB||!UID)return;
  const {data:list,error:le}=await SB.storage.from('vault').list(UID,{search:'boot'+BK+'.mp4'});if(le||!Array.isArray(list))return; /* a failed check must never wipe the saved edit */
  const f=list.find(x=>x.name==='boot'+BK+'.mp4');const c=await caches.open('ds-media');
  if(!f){if(list.length===0&&LS.get('bootvidRemoved'+BK))await c.delete('bootvid'+BK);return}
  const stamp=f.updated_at||f.created_at||String(f.metadata&&f.metadata.size);if(LS.get('bootvidStamp'+BK)===stamp&&await c.match('bootvid'+BK))return;
  const {data:blob,error}=await SB.storage.from('vault').download(UID+'/boot'+BK+'.mp4');if(error||!blob)return;
  await c.put('bootvid'+BK,new Response(blob,{headers:{'Content-Type':'video/mp4'}}));LS.set('bootvidStamp'+BK,stamp);bvStatus()}catch(e){console.warn('boot video',e)}}

/* boot video controls (search menu → "boot video") */
async function bvStatus(){const el=$('bvStat');if(!el)return;try{const c=window.caches?await caches.open('ds-media'):null;const r=c?await c.match('bootvid'+BK):null;
  if(r){const b=await r.blob();el.textContent=`on this device ${(b.size/1048576).toFixed(1)} MB`}else el.textContent='not on this device yet'}catch(e){el.textContent=''}}
function openBootVideo(){openSheet('boot video',`<div class="dim" id="bvStat" style="margin-bottom:10px"></div>
  <div class="bigbtns"><label class="btn p" style="cursor:pointer">Upload new<input type="file" id="bvFile" accept="video/mp4,video/*" hidden></label><button class="btn" type="button" id="bvRefresh">Re-download here</button><button class="btn" type="button" id="bvDel">Remove</button></div>`);bvStatus();
  $('bvFile').onchange=async e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f||!SB||!UID)return;
    if(f.size>50*1048576){$('bvStat').textContent='over 50 MB: trim it first';return}
    $('bvStat').textContent='uploading…';const {error}=await SB.storage.from('vault').upload(UID+'/boot'+BK+'.mp4',f,{upsert:true,contentType:f.type||'video/mp4'});
    if(error){$('bvStat').textContent='upload failed: '+error.message;return}LS.set('bootvidStamp'+BK,null);LS.set('bootvidRemoved'+BK,null);$('bvStat').textContent='Uploaded. Saving…';await cacheBootVideo();flash('boot_video_set')};
  $('bvRefresh').onclick=async()=>{LS.set('bootvidStamp'+BK,null);$('bvStat').textContent='downloading…';await cacheBootVideo();bvStatus()};
  $('bvDel').onclick=async()=>{if(!SB||!UID)return;await SB.storage.from('vault').remove([UID+'/boot'+BK+'.mp4']);LS.set('bootvidRemoved'+BK,1);if(window.caches){const c=await caches.open('ds-media');await c.delete('bootvid'+BK)}LS.set('bootvidStamp'+BK,null);bvStatus()}}

/* no pinch / double-tap zoom, like a real app */
document.addEventListener('gesturestart',e=>e.preventDefault());document.addEventListener('touchmove',e=>{if(e.touches.length>1)e.preventDefault()},{passive:false});

/* a desktop opens straight into full screen. browsers only grant that from a gesture, so it
   rides on the very first click or key press — the tap that wakes the boot is enough. */
(function(){const touch=navigator.maxTouchPoints>1;if(touch||innerWidth<901||!document.documentElement.requestFullscreen)return;
  const go=()=>{off();if(!document.fullscreenElement)document.documentElement.requestFullscreen({navigationUI:'hide'}).catch(()=>{})};
  const off=()=>{removeEventListener('pointerdown',go,true);removeEventListener('keydown',go,true)};
  addEventListener('pointerdown',go,true);addEventListener('keydown',go,true)})();

/* one-time: put Journal into the night routine of both plans (deleting it later sticks) */
async function jNightTask(){if(!M||!M.plans||!M.plans.weekday||!M.plans.weekday.length)return;if((await load('today/mig-journal')))return;try{if(await KV.row('today/mig-journal'))return}catch(e){return}/* no answer is not a no */
  for(const kind of ['weekday','weekend']){const B=M.plans&&M.plans[kind];if(!B||!B.length)continue;
    if(B.some(b=>b.items.some(i=>/journal/i.test(i.item||''))))continue;
    const b=B.find(x=>/night|evening|wind|bed|sleep/i.test(x.title||''))||B[B.length-1];const pre=kind==='weekday'?'wd':'we';
    patch(`${pre}:n:${rid()}`,{time:fmtM(Math.max(b.s,b.e-30)),item:'Journal',type:'Mindset',sched:'Daily',_new:true},{block:b.row,kind})}
  save('today/mig-journal',{at:new Date().toISOString()},true)}
