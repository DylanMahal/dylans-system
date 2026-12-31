/* ================= STORE: Supabase (private to Dylan) with offline cache ================= */
// Every piece of data is one row in table `kv` (user_id, path, data jsonb). Row-level security
// means only the signed-in account can read or write its own rows.
let SB=null,UID=null,R=null,ONLINE=navigator.onLine;
const pend={},busy={},timers={};
function setSync(s,txt){const el=$('sync');if(!el)return;el.className='sync'+(s?' '+s:'');$('syncTxt').textContent=txt}
const KV={
  async get(p){const {data,error}=await SB.from('kv').select('data').eq('path',p).maybeSingle();if(error)throw error;return data?data.data:undefined},
  async set(p,v){const {error}=await SB.from('kv').upsert({user_id:UID,path:p,data:v,updated_at:new Date().toISOString()},{onConflict:'user_id,path'});if(error)throw error},
  async row(p){const {data,error}=await SB.from('kv').select('data,updated_at').eq('path',p).maybeSingle();if(error)throw error;return data||null},
  /* write only if the server still holds the version this copy came from. Answers the new version, or null when it has moved on */
  async cas(p,v,at){const {data,error}=await SB.from('kv').update({data:v,updated_at:new Date().toISOString()}).eq('path',p).eq('updated_at',at).select('updated_at');if(error)throw error;return data&&data.length?data[0].updated_at:null},
  async add(p,v){const {data,error}=await SB.from('kv').insert({user_id:UID,path:p,data:v,updated_at:new Date().toISOString()}).select('updated_at');if(error){if(error.code==='23505')return null;throw error}return data[0].updated_at},
  async list(prefix){const out=[];let from=0;for(;;){const {data,error}=await SB.from('kv').select('path,data,updated_at').like('path',prefix.replace(/[%_]/g,m=>'\\'+m)+'%').order('path').range(from,from+999);if(error)throw error;out.push(...data);if(data.length<1000)break;from+=1000}return out}
};
/* ---------- two devices, one set of documents ----------
   HAVE[path]={at,raw}: the server version the app's own copy came from, and that copy as text. Every save is sent with that version;
   if the server has moved on, the two sets of changes since that copy are put together (merge3) and sent again, so neither device's work is lost.
   Without a known version (never loaded, or loaded with no signal) the server's copy is read first and nothing in it is dropped. */
const HAVE={},LATE={};
const tms=x=>x?+new Date(x)||0:0;
const rawLS=k=>{try{return localStorage.getItem('ds3:'+k)}catch(e){return null}},dropLS=k=>{try{localStorage.removeItem('ds3:'+k)}catch(e){}};
/* an edit on this device that the server hasn't confirmed yet: nothing that arrives may replace it */
const waiting=p=>pend[p]!=null||!!busy[p]||rawLS('outbox:'+p)!=null;
/* made by the app from other documents, or a plain report: the last one written is right */
const PLAIN=/^(widget\/|diag\/|agent\/|sync\/|push\/(q|subs)$)/;
/* what a list is matched by: the first of these every row has, with no repeats */
const MKEYS=['id','at','t','d','k'];
function mKeyOf(lists){const all=lists.flat();if(!all.length)return null;
  if(all.every(x=>typeof x==='string'))return lists.every(l=>new Set(l).size===l.length)?x=>x:null;
  if(all.every(x=>Array.isArray(x)&&typeof x[6]==='string'))return lists.every(l=>new Set(l.map(x=>x[6])).size===l.length)?x=>x[6]:null;/* calendar rows keep their id seventh */
  if(!all.every(x=>x&&typeof x==='object'&&!Array.isArray(x)))return null;
  for(const k of MKEYS){const f=k==='d'?Object.assign(x=>x.d+'|'+(x.g||''),{soft:1}):x=>x[k];if(all.every(x=>typeof x[k]==='string'||typeof x[k]==='number')&&lists.every(l=>new Set(l.map(f)).size===l.length))return f}
  return null}
const isMap=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
/* b: the copy both started from (undefined = unknown), m: this device's, t: the server's, mine: this device's edit is the later one */
function merge3(b,m,t,mine,key){const M=stab(m),T=stab(t);if(M===T)return m;const B=b===undefined?undefined:stab(b);if(B!==undefined){if(M===B)return t;if(T===B)return m}
  if(m===undefined)return t;if(t===undefined)return m;
  if(key==='dw'&&typeof m==='number'&&typeof t==='number'){const z=typeof b==='number'?b:0;return m+t-z}/* minutes added on both */
  const last=mine?m:t;
  if(isMap(m)&&isMap(t)){
    if((m.id!=null&&t.id!=null&&m.id!==t.id)||('ct' in m&&'iv' in m)||('ct' in t&&'iv' in t))return last;/* two different things, or one sealed box */
    const o={},bb=isMap(b)?b:undefined;for(const k of new Set([...Object.keys(t),...Object.keys(m)])){const v=merge3(bb?bb[k]:undefined,m[k],t[k],mine,k);
        /* gone on one side and untouched on the other: it was deleted */
        if(bb&&k in bb&&(!(k in m)&&stab(t[k])===stab(bb[k])||!(k in t)&&stab(m[k])===stab(bb[k])))continue;if(v!==undefined)o[k]=v}
    return o}
  if(Array.isArray(m)&&Array.isArray(t)){const bb=Array.isArray(b)?b:null,key2=mKeyOf(bb?[bb,m,t]:[m,t]);
    if(!key2&&m.length===t.length&&(!bb||bb.length===m.length))return m.map((x,i)=>merge3(bb?bb[i]:undefined,x,t[i],mine));
    if(m.concat(t).some(x=>typeof x==='number'))return last;
    /* no usable key: rows are matched by their whole content, and a repeat counts as another row */
    const tag=l=>{const n={};return l.map(x=>{if(key2)return [String(key2(x)),x];const s=stab(x);n[s]=(n[s]||0)+1;return [s+'#'+n[s],x]})};
    const mm=tag(m),tt=tag(t),TT=new Map(tt),BB=bb&&new Map(tag(bb));
    /* a date alone doesn't make two rows the same one: added on both sides with different values, both are kept */
    if(key2&&key2.soft)mm.forEach(r=>{const o=TT.get(r[0]);if(o&&!(BB&&BB.has(r[0]))&&Object.keys(r[1]).some(k=>k in o&&typeof o[k]!=='object'&&o[k]!==r[1][k]))r[0]+=' (2)'});
    const MM=new Map(mm);
    const out=new Map();for(const k of new Set([...TT.keys(),...MM.keys()])){const im=MM.has(k),it=TT.has(k),ib=!!BB&&BB.has(k);
      if(im&&it)out.set(k,merge3(ib?BB.get(k):undefined,MM.get(k),TT.get(k),mine));
      else{const v=im?MM.get(k):TT.get(k);if(!ib||stab(v)!==stab(BB.get(k)))out.set(k,v)}}
    /* order: the side that moved things keeps its order, and the other side's rows go in after the row they followed */
    const common=k=>MM.has(k)&&BB.has(k),moved=BB&&mm.map(x=>x[0]).filter(common).join('\n')!==[...BB.keys()].filter(common).join('\n');
    const A=(moved?mm:tt).map(x=>x[0]),Z=(moved?tt:mm).map(x=>x[0]);const ord=A.slice(),inA=new Set(A);
    Z.forEach((k,i)=>{if(!inA.has(k)){ord.splice(i?ord.indexOf(Z[i-1])+1:0,0,k);inA.add(k)}});
    return ord.filter(k=>out.has(k)).map(k=>out.get(k))}
  return last}
/* ---------- the same words changed on two devices ----------
   merge3 can only pick one version of a text. For a note or a journal entry the other version is kept as well: a note gets a second note,
   a journal entry gets it underneath. Nothing is added when one version already holds the other, so sending twice adds it once. */
const OTHERD='\n\nFrom your other device:\n';
/* a holds b, starting at the start of a word ("ok" is not inside "look") */
function holdsText(a,b){b=b.trim();if(!b)return true;for(let i=a.indexOf(b);i>=0;i=a.indexOf(b,i+1))if(!i||!/[\p{L}\p{N}]/u.test(a[i-1]))return true;return false}
/* b: what both started from (undefined = unknown). Text added under an entry earlier is compared piece by piece, so it is never added again */
function bothTexts(b,m,t,mine){if(m===t||b===t)return m;if(b===m)return t;if(holdsText(m,t))return m;if(holdsText(t,m))return t;
  const cut=s=>(s||'').split(OTHERD).map(x=>x.trimEnd()),[bh,...bb]=cut(b),[mh,...mm]=cut(m),[th,...tt]=cut(t),known=b!==undefined;let h,low=[];
  if(known&&mh===bh)h=th;else if(known&&th===bh)h=mh;else if(holdsText(mh,th))h=mh;else if(holdsText(th,mh))h=th;else{h=mine?mh:th;low=[mine?th:mh]}
  [...tt,...mm].forEach(x=>{if(!(bb.includes(x)&&!(mm.includes(x)&&tt.includes(x))))low.push(x)});
  const out=[h];low.forEach(x=>{if(!out.some(o=>holdsText(o,x)))out.push(x)});return out.join(OTHERD)}
const holdsNote=(a,b)=>{const pics=(b.match(/<img[^>]*>/g)||[]);return a.includes(b)||pics.every(x=>a.includes(x))&&holdsText(nText(a),nText(b))};
/* the id comes from the words, so the same version never makes two notes */
const textId=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(36)};
async function keepOtherNote(n){const id=n.id+'c'+textId(n.html),p='notes/n-'+id;if(DELD.m[p]||pendDel[p]||waiting(p)||rawLS(p)!=null||await KV.row(p))return;
  const d=document.createElement('div');d.innerHTML=n.html;const first=[...d.childNodes].find(x=>x.textContent.trim()),t=first?first.textContent.trim():'note';
  if(first&&t.length<=60)first.nodeType===1?first.append(' (other copy)'):first.after(' (other copy)');else{const h=document.createElement('h2');h.textContent=t.slice(0,60)+' (other copy)';d.prepend(h)}
  const c={...n,id,html:d.innerHTML,pin:false};delete c.ink;save(p,c,true);if(notesLoaded){NOTES[id]=c;if(cur==='journal'&&JTAB==='notes')renderNotes(true)}}
async function keepBoth(p,b,m,t,mine,v){if(!isMap(m)||!isMap(t)||!isMap(v)||b!==undefined&&!isMap(b))return v;const S=x=>typeof x==='string'?x:'';
  if(p.startsWith('journal/e-')){const text=bothTexts(b&&S(b.text),S(m.text),S(t.text),mine);return text===S(v.text)?v:{...v,text}}
  if(p.startsWith('notes/n-')){const M=S(m.html),T=S(t.html);if(M===T||b&&(M===b.html||T===b.html))return v;const [win,lose]=mine?[m,t]:[t,m],W=S(win.html),O=S(lose.html);
    if(holdsNote(W,O))return {...v,html:W};if(holdsNote(O,W))return {...v,html:O};await keepOtherNote(lose);return {...v,html:W}}
  return v}
/* hand a copy that came from the server to the parts of the app that show it. One that is being typed in answers false and is offered it again later */
function hand(evt,path,data,at){let took=false,any=false;const run=f=>{any=true;try{if(f()!==false)took=true}catch(e){took=true;console.error(e)}};
  if(evt!=='DELETE')(subs[path]||[]).forEach(cb=>run(()=>cb(clone(data),evt)));
  psubs.forEach(([pre,cb])=>{if(path.startsWith(pre))run(()=>cb(evt,path,evt==='DELETE'?null:clone(data)))});
  if(evt==='DELETE'){delete HAVE[path];delete LATE[path]}else if(took){HAVE[path]={at,raw:JSON.stringify(data)};delete LATE[path]}else if(any)LATE[path]={data,at};return took}
addEventListener('focusout',()=>setTimeout(()=>Object.keys(LATE).forEach(handLate),50));
/* a part of the app is ready now: give it the version it had to turn down before */
function handLate(p){const l=LATE[p];if(l&&!waiting(p))hand('UPDATE',p,l.data,l.at)}
/* one waiting edit to the server. Answers what the server now holds */
const MB={},TRY={},SENT=new Set();/* MB: outbox mark and base for a document this device had no room to keep. TRY: the last thing sent (s) and this device's own version then (m), in case only the answer was lost */
async function sendDoc(p,mineRaw){const mine=JSON.parse(mineRaw);if(PLAIN.test(p)){await KV.set(p,mine);return {at:null,data:mine}}
  const mb=MB[p],ob=mb||LS.get('outbox:'+p)||{},baseRaw=mb?mb.raw:rawLS('base:'+p);let base;if(baseRaw!=null)try{base=JSON.parse(baseRaw)}catch(e){}
  let v=mine,at=ob.v||null;
  for(let i=0;i<6;i++){if(p!==DELP&&DELD.m[p])return null;/* deleted here while this was on its way */
    const sent=TRY[p];TRY[p]={s:stab(v),m:mine};if(at){const n=await KV.cas(p,v,at);if(n)return {at:n,data:v,merged:v!==mine}}
    const r=await KV.row(p);if(r&&sent&&stab(r.data)===sent.s)base=sent.m;
    if(!r){const n=await KV.add(p,v);if(n)return {at:n,data:v,merged:v!==mine};at=null;continue}
    const later=(ob===2?0:ob.t||Date.now())>=tms(r.updated_at);v=await keepBoth(p,base,mine,r.data,later,merge3(base,mine,r.data,later));at=r.updated_at;
    if(stab(v)===stab(r.data))return {at,data:r.data,merged:stab(v)!==stab(mine)}}
  throw new Error('changed too often, will retry')}
async function remoteWrite(p){
  if(!R||busy[p])return;const five=()=>new Promise(r=>setTimeout(r,5000));if(p!==DELP)await Promise.race([delOk,five()]);if(catching)await Promise.race([catching,five()]);
  if(!R||busy[p]||pend[p]==null)return;busy[p]=true;setSync('busy','saving');
  try{
    while(pend[p]!==undefined&&pend[p]!==null){const v=pend[p];pend[p]=null;let raw,r;
      try{raw=JSON.stringify(v);r=await sendDoc(p,raw)}
      catch(e){pend[p]=pend[p]??v;if(ONLINE)syncErr(p,e);setSync('',ONLINE?'save failed '+String((e&&(e.message||e.code))||e).slice(0,40):'offline will retry');busy[p]=false;scheduleRetry();return}
      delete TRY[p];if(r&&r.at)SENT.add(tms(r.at));
      if(!r||DELD.m[p]&&pend[p]==null)continue;hadAdd(p);delete LATE[p];if(PLAIN.test(p))continue;
      /* the app still holds what it sent. If the server ended up with more, that is handed over, unless another edit is already waiting */
      HAVE[p]={at:r.merged?null:r.at,raw};
      if(pend[p]!=null){setBase(p);continue}
      delete MB[p];if(r.merged){dropLS('outbox:'+p);dropLS('base:'+p);keep(p,r.data);busy[p]=false;hand('MERGE',p,r.data,r.at);if(pend[p]!=null&&!busy[p])busy[p]=true}}
    if(pend[p]==null){dropLS('outbox:'+p);dropLS('base:'+p);if(BIG.test(p))dropLS(p)}{const k=p.replace(/-.*/,'');if(SYNCERR[p]||!SYNCOK[k]){SYNCOK[k]=new Date().toISOString().slice(11,16);syncErr(p,null)}}okSync();
  }finally{busy[p]=false;if(pendDel[p])removeRemote(p)}
}
/* writes the server refuses are listed in diag/sync (written directly, so a failing path can't block it) and keep the sync label off 'synced' until they go through */
const SYNCERR={},SYNCOK={};let syncErrT=null;
function syncErr(p,e){if(e)SYNCERR[p]={m:String((e&&[e.code,e.message,e.details,e.hint].filter(Boolean).join(' | '))||e).slice(0,300),at:new Date().toISOString(),n:((SYNCERR[p]&&SYNCERR[p].n)||0)+1};else delete SYNCERR[p];
  clearTimeout(syncErrT);syncErrT=setTimeout(()=>{KV.set('diag/sync',{at:new Date().toISOString(),ua:navigator.userAgent.slice(0,120),fail:SYNCERR,ok:SYNCOK}).catch(()=>{})},1500)}
let retryT=null;function scheduleRetry(){clearTimeout(retryT);retryT=setTimeout(flushAll,8000)}
function flushAll(){Object.keys(pend).forEach(p=>{if(pend[p]!=null)remoteWrite(p)});Object.keys(pendDel).forEach(p=>removeRemote(p))}
addEventListener('online',()=>{ONLINE=true;catchUp();flushAll()});/* in this order: what was deleted elsewhere is known before old edits go out */addEventListener('offline',()=>{ONLINE=false;setSync('','offline')});
/* every save is marked in the outbox until the server confirms it: when it was made (t) and the version it was made on (v), with that
   version's content in base:<path>. A write that failed and was lost when the app closed is sent, and put together with newer work, on the next start */
function setBase(p){delete MB[p];const h=HAVE[p];if(h&&h.raw&&h.raw.length<4e5)try{localStorage.setItem('ds3:base:'+p,h.raw)}catch(e){dropLS('base:'+p)}else dropLS('base:'+p);
  LS.set('outbox:'+p,{t:Date.now(),v:(h&&h.at)||null})}
function save(p,v,now){
  if(!waiting(p)){const pd=pendDel[p];if(pd){HAVE[p]={at:pd.v,raw:null}}setBase(p)}else{const o=LS.get('outbox:'+p);LS.set('outbox:'+p,{v:null,...(isMap(o)?o:{}),t:Date.now()})}
  if(pendDel[p]){delete pendDel[p];LS.set('penddel',pendDel)}
  if(DELD.m[p]&&p!==DELP){delete DELD.m[p];save(DELP,DELD)}
  /* no room: an older copy must not stay behind and be sent as if it were this edit */
  if(!LS.set(p,v)){const o=LS.get('outbox:'+p);MB[p]={...(MB[p]||{...(isMap(o)?o:{}),raw:rawLS('base:'+p)}),t:Date.now()};['','outbox:','base:'].forEach(x=>dropLS(x+p))}
  if(!R)return;pend[p]=v;clearTimeout(timers[p]);timers[p]=setTimeout(()=>remoteWrite(p),now?0:450)}

/* ---------- deletes ----------
   A delete is remembered on this device until the server has done it, and for 90 days in sys/deleted, so a device that still holds an old copy
   doesn't put it back. An edit made after the delete wins, and saving the document again takes it off the list. */
/* delOk: the list has been read since the app opened. Nothing is sent before that, or an old edit could bring back what another device deleted */
let delOk=Promise.resolve();const DELP='sys/deleted';let DELD={m:{}};const pendDel=LS.get('penddel')||{};
async function removeRemote(p){const d=pendDel[p];if(!d||!R||busy[p])return;/* a save on its way has to land first, or it would arrive after the delete */
  try{const {data,error}=await SB.from('kv').delete().eq('path',p).lte('updated_at',d.at).select('path');if(error)throw error;if(pendDel[p]!==d)return;
    const r=data&&data.length?null:await KV.row(p);if(pendDel[p]!==d)return;delete pendDel[p];LS.set('penddel',pendDel);
    /* it was edited somewhere else after it was deleted here: bring it back */
    if(r){if(DELD.m[p]){delete DELD.m[p];save(DELP,DELD)}onRemote('UPDATE',p,r.data,r.updated_at)}}catch(e){scheduleRetry()}}
function removeDoc(p){const h=HAVE[p],o=LS.get('outbox:'+p);clearTimeout(timers[p]);['','outbox:','base:'].forEach(x=>dropLS(x+p));delete pend[p];delete HAVE[p];delete LATE[p];
  const at=new Date(Math.max(Date.now(),tms(h&&h.at)+1)).toISOString();DELD.m[p]=at;Object.keys(DELD.m).forEach(k=>{if(Date.now()-tms(DELD.m[k])>90*864e5)delete DELD.m[k]});save(DELP,DELD);
  pendDel[p]={at,v:(h&&h.at)||(o&&o.v)||null};LS.set('penddel',pendDel);if(R)removeRemote(p)}
/* the list from the server or another device: let go of old copies, but never of something edited after the delete */
function applyDeleted(d){DELD={m:{},...(d||{})};let kept=false;for(const [p,at] of Object.entries(DELD.m)){if(rawLS(p)==null&&!HAVE[p])continue;const o=LS.get('outbox:'+p);
    if(waiting(p)&&(!isMap(o)||o.t>tms(at))){delete DELD.m[p];kept=true;continue}if(busy[p])continue;if(HAVE[p]&&tms(HAVE[p].at)>tms(at))continue;
    clearTimeout(timers[p]);delete pend[p];['','outbox:','base:'].forEach(x=>dropLS(x+p));if(HAVE[p])hand('DELETE',p)}
  if(kept)save(DELP,DELD)}

/* key-order-independent JSON: Postgres jsonb reorders keys, so a plain stringify never matched our own echoes */
const stab=v=>JSON.stringify(v,(k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.keys(x).sort().reduce((o,k2)=>(o[k2]=x[k2],o),{}):x);
const clone=o=>o==null?o:JSON.parse(JSON.stringify(o));
/* older photos are text inside these documents and fill this device. Once the server has them they are not kept here as well */
const BIG=/^gym\/[wx]p-/;const keep=(p,data)=>{if(BIG.test(p))dropLS(p);else LS.set(p,data)};
/* ---------- start-up ----------
   BOOTC: documents the app opens with from this device's own copy, once each. They have no server version yet (HAVE.at is null), so an edit
   made on one is put together with the server's copy like any offline edit, and the first catch-up reads every one of them again.
   BOOTQ: documents this device doesn't have, asked for together in one go instead of one after another.
   upToDate: that first catch-up is done. Until then nothing that is worked out from other documents (widget, reminders, the sheet queue) is published. */
const BOOTC=new Set(),BOOTQ=new Map(),READ=new Set();/* READ: the server has answered for these, even if only to say there is no such document */
let upToDate=false;
async function getRows(ps){const parts=[];for(let i=0;i<ps.length;i+=40)parts.push(ps.slice(i,i+40));
  const rs=await Promise.all(parts.map(async x=>{const {data,error}=await SB.from('kv').select('path,data,updated_at').in('path',x);if(error)throw error;return data}));return rs.flat()}
function bootAsk(ps){if(!R||!ONLINE||!ps.length)return;const all=getRows(ps).then(rs=>new Map(rs.map(r=>[r.path,r])));all.catch(()=>{});ps.forEach(p=>{const q=all.then(m=>m.get(p)||null);q.catch(()=>{});BOOTQ.set(p,q)})}
/* a copy just read from the server. If another part of the app already holds an older one, it gets this too */
function took(p,data,at){const h=HAVE[p];if(h&&tms(h.at)===tms(at)){if(rawLS(p)==null)keep(p,data);return}keep(p,data);
  /* then HAVE stays on the version that part holds until it has taken this one, so a save made before that is still put together with it */
  if(h&&(subs[p]||psubs.some(([pre])=>p.startsWith(pre)))){queueHand('UPDATE',p,data,at);return}HAVE[p]={at,raw:JSON.stringify(data)};delete LATE[p]}
/* this device's own copy: right while an edit is waiting, and all there is without signal */
function own(p){const v=LS.get(p);if(v!=null&&!HAVE[p])HAVE[p]={at:null,raw:rawLS(p)};return v}
async function load(p){if(R&&ONLINE&&!waiting(p)&&!pendDel[p]){
  if(BOOTC.delete(p)&&rawLS(p)!=null)return clone(own(p));/* start-up: this device's copy now, the server's when the first catch-up brings it */
  const q=BOOTQ.get(p);BOOTQ.delete(p);
  try{const r=await (q&&!HAVE[p]?q.catch(()=>KV.row(p)):KV.row(p));READ.add(p);if(waiting(p)||pendDel[p])return own(p);if(r){took(p,r.data,r.updated_at);return clone(r.data)}if(DELD.m[p])dropLS(p)}catch(e){}}return own(p)}
async function listDocs(prefix){if(R&&ONLINE){try{const rows=await KV.list(prefix),out=[],seen=new Set();
    rows.forEach(r=>{const p=r.path;seen.add(p);if(pendDel[p])return;if(waiting(p)){const v=own(p);if(v!=null)out.push({path:p,data:v,at:r.updated_at});return}took(p,r.data,r.updated_at);out.push({path:p,data:clone(r.data),at:r.updated_at})});
    /* made here and not sent yet */
    lsKeys('outbox:'+prefix).forEach(k=>{const p=k.slice(7);if(seen.has(p))return;const v=own(p);if(v!=null)out.push({path:p,data:v})});return out}catch(e){}}
  return lsKeys(prefix).map(p=>({path:p,data:own(p)})).filter(r=>r.data!=null)}
function lsKeys(prefix){const out=[];try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('ds3:'+prefix))out.push(k.slice(4))}}catch(e){}return out}
// live updates from other devices and the laptop agent
const subs={},psubs=[];
watch(DELP,d=>applyDeleted(d));
function watch(p,cb){(subs[p]=subs[p]||[]).push(cb)}
function watchPrefix(prefix,cb){psubs.push([prefix,cb])}
/* remote changes: drop ones that change nothing, batch bursts into one pass, and keep the scroll where it was */
const rq=new Map();let rqT=null,rqAt=0;
/* times come from each device's own clock. An edit that looks older than ours, and isn't our own coming back, is checked against the server */
const again=new Set();function askAgain(p){if(again.has(p))return;again.add(p);setTimeout(async()=>{again.delete(p);try{const r=await KV.row(p);if(r)onRemote('UPDATE',p,r.data,r.updated_at,true)}catch(e){}},400)}
function onRemote(evt,path,data,at,sure){BOOTQ.delete(path);/* newer than what was asked for at start-up */
  if(waiting(path)||pendDel[path])return;/* this device's edit goes out against the old version, so the two get put together */
  const h=HAVE[path];
  if(evt!=='DELETE'){if(h&&h.at&&(tms(at)===tms(h.at)||!sure&&tms(at)<tms(h.at))){if(tms(at)<tms(h.at)&&!SENT.has(tms(at)))askAgain(path);return}const same=stab(LS.get(path))===stab(data);if(same&&h&&!LATE[path]&&!rq.has(path)){h.at=at;return}keep(path,data);if(same&&!h)return}
  else dropLS(path);
  queueHand(evt,path,data,at)}
function queueHand(evt,path,data,at){if(!rq.size)rqAt=Date.now();rq.delete(path);rq.set(path,[evt,data,at]);clearTimeout(rqT);rqT=setTimeout(flushRemote,Date.now()-rqAt>1500?0:350)}
function flushRemote(){const y=scrollY,q=[...rq];rq.clear();
  for(const [path,[evt,data,at]] of q){if(waiting(path)||pendDel[path])continue;hand(evt,path,data,at)}
  if(Math.abs(scrollY-y)>2)scrollTo(0,y)}

/* ---------- catching up ----------
   Live updates stop while the app is in the background or the signal drops, and what was missed is never sent again. So when it comes back:
   ask which documents changed since last time (names and times only), then fetch just those. Saves wait until it has finished. */
let catching=null,caughtAt=0,catchLast=0;
function catchUp(){if(!R||!ONLINE||!booted)return Promise.resolve();if(catching)return catching;if(Date.now()-catchLast<3000)return Promise.resolve();
  return catching=(async()=>{const t0=Date.now(),first=!upToDate;if(first)BOOTC.clear();/* from here on a copy kept on this device would not be read again */
    /* what was deleted, or saved, on this device while this was on its way is newer than the answer */
    const newer=at=>tms(at)>=t0,put=r=>{if(!newer(DELD.m[r.path]))onRemote('UPDATE',r.path,r.data,r.updated_at,true)};
    try{
    /* the first one also reads again whatever the app opened from this device, and which edits are still queued */
    const old=first?[...new Set([...Object.keys(HAVE).filter(p=>!HAVE[p].at),...[DELP,'stack/groups','stack/dates','gym/units'].filter(p=>!HAVE[p])])].filter(p=>!waiting(p)&&!pendDel[p]&&!PLAIN.test(p)&&!p.startsWith('edits/')):[];/* those are read before sign-in or without signal, so a new device has never asked for them */
    const more=first?Promise.all([getRows(old),KV.list('edits/')]):null;if(more)more.catch(()=>{});
    const since=new Date(caughtAt-15*6e4).toISOString(),want=[];/* 15 minutes over, for a device whose clock is behind */
    for(let from=0;;from+=1000){const {data,error}=await SB.from('kv').select('path,updated_at').gt('updated_at',since).order('path').range(from,from+999);if(error)throw error;
      data.forEach(r=>{const p=r.path,h=HAVE[p];if(waiting(p)||pendDel[p]||PLAIN.test(p)&&!subs[p])return;if(h?tms(r.updated_at)!==tms(h.at):subs[p]||psubs.some(([pre])=>p.startsWith(pre)))want.push(p)});if(data.length<1000)break}
    want.sort((a,b)=>(b===DELP)-(a===DELP));
    for(let i=0;i<want.length;i+=40){const {data,error}=await SB.from('kv').select('path,data,updated_at').in('path',want.slice(i,i+40));if(error)throw error;data.forEach(put)}
    if(first){const [rs,eds]=await more,on=new Set(eds.map(r=>r.path));rs.concat(eds).forEach(put);
      new Set([...lsKeys('edits/'),...Object.keys(EDITS.p).map(k=>'edits/'+k)]).forEach(p=>{if(!on.has(p)&&!waiting(p)&&!newer(HAVE[p]&&HAVE[p].at))onRemote('DELETE',p)})}
    clearTimeout(rqT);flushRemote();caughtAt=t0;catchLast=Date.now();if(first){upToDate=true;nowFresh()}}
    catch(e){console.warn('catch up',e);if(first&&ONLINE){setSync('','loading failed, will retry');setTimeout(()=>{if(!upToDate)catchUp()},8000)}}finally{catching=null}})()}
/* everything is up to date for the first time since the app opened: say so, and publish what waited for it */
function nowFresh(){BOOTC.clear();BOOTQ.clear();okSync();schedulePublishOps();schedWidget();rescueLocal();if(listsIn)pushSync();if(!PFL)loadStackStatus().catch(e=>nxErr(e,'stack'))}
function okSync(){if(!upToDate)return setSync(ONLINE?'busy':'',ONLINE?'checking':'offline');const n=Object.keys(SYNCERR).length;setSync(n?'':'on',n?n+' not saving':'synced')}
let channel=null;
function startRealtime(){
  if(channel)SB.removeChannel(channel);
  channel=SB.channel('kv-'+UID).on('postgres_changes',{event:'*',schema:'public',table:'kv',filter:'user_id=eq.'+UID},pl=>{
    const row=pl.eventType==='DELETE'?pl.old:pl.new;if(!row||!row.path)return;onRemote(pl.eventType,row.path,row.data,row.updated_at)}).subscribe(st=>{if(st==='SUBSCRIBED'){okSync();catchUp()}else if(st==='CHANNEL_ERROR'||st==='TIMED_OUT')setSync('','live updates paused')});
}
// catch up after the app was in the background
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&R&&typeof refreshAfterResume==='function'){if(channel&&!/^join(ed|ing)$/.test(channel.state))startRealtime();refreshAfterResume()}});
