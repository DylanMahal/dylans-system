/* ================= TOOLS: keys — a vault encrypted on the device ================= */
// Only ciphertext ever leaves this page. kv 'tools/keys' = {v,salt,it,iv,ct}: AES-256-GCM, key from
// PBKDF2-SHA256 over a passphrase that is never stored, sent or logged. The key is non-extractable,
// lives in memory only, and is dropped on lock (button, 5 min idle, 60 s in the background).
const PV={doc:null,key:null,items:null,q:'',edit:null,chg:false,err:'',hid:0,t:0,loaded:false,bound:false,bioOn:false,fx:'boot',open:null,rv:null,until:0};
const PV_IT=600000,PV_IDLE=5*60e3,PV_BG=60e3;
const pvB64=u=>{u=new Uint8Array(u);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)};
const pvU8=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function pvDerive(pass,salt,it){const m=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:it,hash:'SHA-256'},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function pvOpen(doc,key){const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:pvU8(doc.iv)},key,pvU8(doc.ct));return (JSON.parse(new TextDecoder().decode(pt)).items)||[]}
async function pvSeal(key,salt,it){const iv=crypto.getRandomValues(new Uint8Array(12));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode(JSON.stringify({items:PV.items})));
  PV.doc={v:1,salt,it,iv:pvB64(iv),ct:pvB64(ct),at:Date.now()};save('tools/keys',PV.doc,true)}
function pvLock(){PV.key=null;PV.items=null;PV.edit=null;PV.chg=false;PV.bioOn=false;PV.open=null;PV.rv=null;PV.fx='boot';PV.q='';clearTimeout(PV.t);const el=$('t-keys');if(el){el.innerHTML='';if(cur==='tools'&&TOOLV==='keys')renderKeys()}}
function pvPoke(){clearTimeout(PV.t);if(PV.key){PV.until=Date.now()+PV_IDLE;PV.t=setTimeout(pvLock,PV_IDLE)}}
// Face ID / Touch ID: a platform passkey with the WebAuthn PRF extension. Its PRF output (only released
// after the biometric check) is HKDF'd into an AES key that wraps the passphrase; the wrapped blob stays
// in this device's localStorage and is useless without the passkey. A passphrase change makes it stale.
const PV_BK='pvbio';
const pvBioName=()=>/iPhone/.test(navigator.userAgent)?'Face ID':(/iPad/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1))?'Touch ID':'passkey';
function pvBioGet(){try{const b=JSON.parse(localStorage.getItem(PV_BK)||'null');return b&&PV.doc&&b.s===PV.doc.salt?b:null}catch(e){return null}}
async function pvBioOk(){try{return !!(window.PublicKeyCredential&&await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable())}catch(e){return false}}
async function pvBioKey(out){const m=await crypto.subtle.importKey('raw',out,'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new Uint8Array(32),info:new TextEncoder().encode('pv-bio')},m,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
async function pvBioPrf(id,salt){const c=await navigator.credentials.get({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rpId:location.hostname,
    allowCredentials:[{type:'public-key',id:pvU8(id)}],userVerification:'required',timeout:60000,extensions:{prf:{eval:{first:pvU8(salt)}}}}});
  const r=c&&c.getClientExtensionResults().prf;if(!r||!r.results||!r.results.first)throw new Error('noprf');return r.results.first}
async function pvBioEnroll(pass){const salt=pvB64(crypto.getRandomValues(new Uint8Array(32)));
  const c=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),rp:{id:location.hostname,name:'system vault'},
    user:{id:crypto.getRandomValues(new Uint8Array(16)),name:'vault',displayName:'vault'},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
    authenticatorSelection:{authenticatorAttachment:'platform',residentKey:'required',userVerification:'required'},timeout:60000,extensions:{prf:{eval:{first:pvU8(salt)}}}}});
  const id=pvB64(c.rawId),r=c.getClientExtensionResults().prf;if(!r||r.enabled===false)throw new Error('noprf');
  const out=r.results&&r.results.first?r.results.first:await pvBioPrf(id,salt);
  const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},await pvBioKey(out),new TextEncoder().encode(pass));
  localStorage.setItem(PV_BK,JSON.stringify({id,salt,iv:pvB64(iv),ct:pvB64(ct),s:PV.doc.salt}))}
async function pvBioUnlock(b){const bb=pvBioGet();if(!bb)return;b.disabled=true;const f=b.closest('form');
  try{const k0=await pvBioKey(await pvBioPrf(bb.id,bb.salt));
    const pass=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:pvU8(bb.iv)},k0,pvU8(bb.ct)));
    f&&f.classList.add('busy');const k=await pvDerive(pass,pvU8(PV.doc.salt),PV.doc.it||PV_IT);PV.items=await pvOpen(PV.doc,k);PV.key=k;PV.fx='grant'}
  catch(x){if(x&&x.name==='NotAllowedError'){b.disabled=false;return}PV.err=pvBioName()+" failed · use passphrase";PV.fx='shake'}renderKeys()}
function pvGen(n=20){const cs='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_=+?';const out=[];
  while(out.length<n){const b=crypto.getRandomValues(new Uint8Array(32));for(const x of b){if(x<cs.length*Math.floor(256/cs.length)&&out.length<n)out.push(cs[x%cs.length])}}return out.join('')}
async function pvCopy(v,b){try{await navigator.clipboard.writeText(v)}catch(e){const t=document.createElement('textarea');t.value=v;t.setAttribute('readonly','');t.style.cssText='position:fixed;opacity:0;top:0';document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(x){}t.remove()}
  if(b){const o=b.textContent;b.textContent='copied';b.classList.add('ok');setTimeout(()=>{b.textContent=o;b.classList.remove('ok')},1200)}}
const PVI='autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore'; // keep fields out of spellcheck services and autofill
async function loadKeys(){PV.bioAv=await pvBioOk();PV.doc=await load('tools/keys').catch(()=>null)||null;PV.loaded=true;renderKeys()}
const PV_PX=['....XXXX....','...XX..XX...','..XX....XX..','..XX....XX..','.XXXXXXXXXX.','.XX......XX.','.XX..XX..XX.','.XX..XX..XX.','.XX...X..XX.','.XX......XX.','.XXXXXXXXXX.'];
const pvPix=()=>`<svg class="pv-px" viewBox="0 0 12 11" shape-rendering="crispEdges" aria-hidden="true">${PV_PX.map((r,y)=>[...r].map((c,x)=>c==='X'?`<rect x="${x}" y="${y}" width="1" height="1"/>`:'').join('')).join('')}</svg>`;
const pvHue=s=>{let h=7;for(const c of String(s||'?'))h=(h*31+c.charCodeAt(0))%360;return h};
const pvNow=()=>new Date().toTimeString().slice(0,5);
const pvWin=(title,body,cls,close)=>`<div class="pv-win ${cls||''}"><div class="pv-tb"><span class="pv-tt">${title}</span><span class="pv-tbb"><i aria-hidden="true">_</i><i aria-hidden="true">&#9633;</i>${close?`<button type="button" id="pvLock2" aria-label="Lock">&times;</button>`:'<i aria-hidden="true">&times;</i>'}</span></div><div class="pv-wb">${body}</div></div>`;
const PV_FX={boot:' pv-boot',shake:' pv-shake',grant:' pv-grant'};
function renderKeys(){const el=$('t-keys');if(!el)return;if(!PV.loaded){el.innerHTML='<div class="pv-crt"><div class="pv-scr"><div class="pv-boottx"><div>reading keychain…</div></div></div></div>';loadKeys();return}
  pvBind();const fx=PV_FX[PV.fx]||'';PV.fx='';
  if(!PV.key){const fresh=!PV.doc,bio=!fresh&&pvBioGet();
    el.innerHTML=`<div class="pv-crt${fx}"><div class="pv-scr">
      <div class="pv-boottx" aria-hidden="true"><div>SYS.VAULT BIOS v4.20 &middot; AES-256-GCM</div><div>keychain ${fresh?'not found ... <b>INIT</b>':'mounted ... <b>LOCKED</b>'}</div><div>awaiting operator<span class="pv-cur">_</span></div></div>
      ${pvWin(fresh?'SETUP.EXE':'LOGON.EXE',`<div class="pv-who"><div class="pv-ava">${pvPix()}</div><div class="pv-whot"><div class="pv-uname">operator</div><div class="pv-usub">${fresh?'create your vault':'this vault is locked'}</div></div></div>
        ${fresh?`<p class="pv-p">Everything is encrypted on this device before it's saved. The database only ever sees scrambled data.</p><p class="pv-p pv-warn">There is no reset. Forget the passphrase and nobody can open this, including you.</p>`:''}
        <form id="pvGate" class="pv-form"><div class="pv-lbl">${fresh?'choose a passphrase':'passphrase'}</div><input class="pv-in" type="password" id="pvPass" aria-label="master passphrase" placeholder="${fresh?'10+ characters':'••••••••'}" ${PVI}>
        ${fresh?`<input class="pv-in" type="password" id="pvPass2" aria-label="passphrase again" placeholder="type it again" ${PVI}>`:''}
        <div class="pv-prog" aria-hidden="true"><i></i></div><div class="pv-err" id="pvErr" role="alert">${esc(PV.err)}</div>
        <div class="pv-acts">${bio?`<button type="button" class="pv-b" id="pvBio"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M9 9.5v1M15 9.5v1M12 9.5V13h-1M9.5 15.5a3.5 3.5 0 0 0 5 0"/></svg>${pvBioName()}</button>`:''}<button class="pv-b pv-bp" type="submit" id="pvGo">${fresh?'Create vault':'Log on'}</button></div></form>`,'pv-logon')}
      <div class="pv-task"><span class="pv-led"></span><span>SECURE</span><span class="pv-clk" id="pvClk">${pvNow()}</span></div></div></div>`;
    PV.err='';setTimeout(()=>{const i=$('pvPass');if(i&&!PHONE)i.focus()},50);return}
  const q=PV.q.trim().toLowerCase(),list=PV.items.filter(x=>!q||[x.name,x.user,x.url].some(s=>String(s||'').toLowerCase().includes(q))).sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  const fld=(k,v,id)=>{const rv=id&&PV.rv===id;return `<div class="pv-f"><span class="pv-k">${k}</span><span class="pv-val${id?' pv-mono':''}">${id&&!rv?'&bull;'.repeat(Math.min(14,Math.max(8,v.length))):esc(v)}</span>${id?`<button type="button" class="pv-b pv-sm" data-rv="${esc(id)}">${rv?'hide':'show'}</button>`:''}<button type="button" class="pv-b pv-sm${id?' pv-bp':''}" data-cp="${esc(v)}">copy</button></div>`};
  const card=x=>{if(PV.edit===x.id)return pvForm(x);const o=PV.open===x.id;
    return `<div class="pv-it${o?' open':''}" style="--h:${pvHue(x.name)}"><button type="button" class="pv-ih" data-op="${esc(x.id)}" aria-expanded="${o}"><span class="pv-ico">${esc((String(x.name||'?').trim()[0]||'?').toUpperCase())}</span><span class="pv-nm"><b>${esc(x.name||'untitled')}</b><small>${esc(x.user||x.url||'')}</small></span><span class="pv-chev">&#9656;</span></button>
      ${o?`<div class="pv-det">${x.user?fld('user',x.user):''}${x.pw?fld('pass',x.pw,x.id):''}${x.url?`<div class="pv-f"><span class="pv-k">url</span><span class="pv-val pv-dimv">${esc(x.url)}</span></div>`:''}${x.note?`<div class="pv-note">${esc(x.note)}</div>`:''}<div class="pv-dacts"><button type="button" class="pv-b pv-sm" data-ed="${esc(x.id)}">edit</button></div></div>`:''}</div>`};
  el.innerHTML=`<div class="pv-crt pv-on${fx}"><div class="pv-scr">
    ${pvWin('KEYCHAIN.EXE',`<div class="pv-menu"><button type="button" class="pv-b pv-bp" id="pvAdd">+ New</button><div class="pv-srch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg><input class="pv-in" id="pvQ" aria-label="search" placeholder="search ${PV.items.length}" value="${esc(PV.q)}" ${PVI}></div><button type="button" class="pv-b" id="pvLock">Lock</button></div>
      ${PV.edit==='new'?pvForm({id:'new'}):''}
      <div class="pv-list">${list.map(card).join('')||`<div class="pv-empty">${q?'no match':'no keys yet. tap + new'}</div>`}</div>
      <div class="pv-status"><span>${list.length} object(s)</span><span>AES-256</span><span id="pvTmr">lock 5:00</span></div>`,'pv-main',1)}
    ${PV.chg?pvWin('PASSWD.EXE',`<form id="pvChg" class="pv-form"><input class="pv-in" type="password" id="pvOld" aria-label="current passphrase" placeholder="current passphrase" ${PVI}><input class="pv-in" type="password" id="pvNew" aria-label="new passphrase" placeholder="new passphrase (10+)" ${PVI}><input class="pv-in" type="password" id="pvNew2" aria-label="new passphrase again" placeholder="new again" ${PVI}><div class="pv-err" id="pvErr"></div><div class="pv-acts"><button class="pv-b" type="button" id="pvChgX">Cancel</button><button class="pv-b pv-bp" type="submit">Change</button></div></form>`,'pv-sub')
      :PV.bioOn?pvWin('BIOMETRIC.SYS',`<form id="pvBioF" class="pv-form"><div class="pv-lbl">confirm passphrase to turn on ${pvBioName()}</div><input class="pv-in" type="password" id="pvBioP" aria-label="master passphrase" placeholder="passphrase" ${PVI}><div class="pv-err" id="pvErr"></div><div class="pv-acts"><button class="pv-b" type="button" id="pvBioX">Cancel</button><button class="pv-b pv-bp" type="submit" id="pvBioGo">Turn on</button></div></form>`,'pv-sub')
      :`<div class="pv-links"><button type="button" class="pv-link" id="pvChgO">change passphrase</button>${pvBioGet()?`<button type="button" class="pv-link" id="pvBioOff">turn off ${pvBioName()}</button>`:PV.bioAv?`<button type="button" class="pv-link" id="pvBioO">set up ${pvBioName()}</button>`:''}</div>`}
  </div></div>`;
  pvPoke();pvTick()}
function pvTick(){const t=$('pvTmr');if(t&&PV.key){const r=Math.max(0,Math.ceil((PV.until-Date.now())/1000));t.textContent='lock '+Math.floor(r/60)+':'+String(r%60).padStart(2,'0')}const c=$('pvClk');if(c)c.textContent=pvNow()}
function pvForm(x){return `<form class="pv-dlg" data-fid="${esc(x.id)}"><div class="pv-dt">${x.id==='new'?'NEW KEY':'PROPERTIES'}</div>
  <div class="pv-lbl">name</div><input class="pv-in" name="name" aria-label="name" placeholder="site / app" value="${esc(x.name)}" ${PVI}>
  <div class="pv-lbl">username</div><input class="pv-in" name="user" aria-label="username" placeholder="username / email" value="${esc(x.user)}" ${PVI}>
  <div class="pv-lbl">password</div><div class="pv-gen"><input class="pv-in pv-mono" name="pw" aria-label="password" placeholder="password" value="${esc(x.pw)}" ${PVI}><button type="button" class="pv-b pv-sm" data-gen="1">generate</button></div>
  <div class="pv-acts">${x.id!=='new'?`<button class="pv-b pv-del" type="button" data-del="${esc(x.id)}">Delete</button>`:''}<button class="pv-b" type="button" data-x="1">Cancel</button><button class="pv-b pv-bp" type="submit">Save</button></div></form>`}
function pvBind(){if(PV.bound)return;PV.bound=true;const el=$('t-keys');
  el.addEventListener('submit',async e=>{e.preventDefault();const f=e.target;
    if(f.id==='pvGate'){const p=$('pvPass').value,b=$('pvGo');
      if(!PV.doc){if(p.length<10){$('pvErr').textContent='at least 10 characters';return}if(p!==$('pvPass2').value){$('pvErr').textContent="they don't match";return}
        b.disabled=true;f.classList.add('busy');const ex=await load('tools/keys').catch(()=>null);if(ex&&ex.ct){PV.doc=ex;PV.err='a vault already exists. unlock it';return renderKeys()}const salt=crypto.getRandomValues(new Uint8Array(16));PV.key=await pvDerive(p,salt,PV_IT);PV.items=[];await pvSeal(PV.key,pvB64(salt),PV_IT);PV.fx='grant';renderKeys();return}
      if(!p)return;b.disabled=true;f.classList.add('busy');try{const k=await pvDerive(p,pvU8(PV.doc.salt),PV.doc.it||PV_IT);PV.items=await pvOpen(PV.doc,k);PV.key=k;PV.fx='grant'}catch(x){PV.err='ACCESS DENIED';PV.fx='shake'}renderKeys();return}
    if(f.id==='pvBioF'){const p=$('pvBioP').value,er=$('pvErr'),b=$('pvBioGo');
      try{await pvOpen(PV.doc,await pvDerive(p,pvU8(PV.doc.salt),PV.doc.it||PV_IT))}catch(x){er.textContent='passphrase is wrong';return}
      b.disabled=true;try{await pvBioEnroll(p);PV.bioOn=false;renderKeys()}catch(x){b.disabled=false;er.textContent=x&&x.message==='noprf'?"this device can't do it (needs iOS 18 or later)":x&&x.name==='NotAllowedError'?'cancelled':'failed: '+(x&&x.name||'error')}return}
    if(f.id==='pvChg'){const o=$('pvOld').value,n=$('pvNew').value,er=$('pvErr');if(n.length<10){er.textContent='at least 10 characters';return}if(n!==$('pvNew2').value){er.textContent="new ones don't match";return}
      try{await pvOpen(PV.doc,await pvDerive(o,pvU8(PV.doc.salt),PV.doc.it||PV_IT))}catch(x){er.textContent='current passphrase is wrong';return}
      const salt=crypto.getRandomValues(new Uint8Array(16));PV.key=await pvDerive(n,salt,PV_IT);await pvSeal(PV.key,pvB64(salt),PV_IT);localStorage.removeItem(PV_BK);PV.chg=false;renderKeys();return}
    if(f.dataset.fid&&PV.key){const v=Object.fromEntries(new FormData(f));Object.keys(v).forEach(k=>v[k]=String(v[k]).trim());if(!v.name&&!v.user&&!v.pw)return;
      if(f.dataset.fid==='new')PV.items.push({id:rid(),...v,at:Date.now()});else{const it=PV.items.find(x=>x.id===f.dataset.fid);if(it)Object.assign(it,v,{at:Date.now()})}
      PV.edit=null;await pvSeal(PV.key,PV.doc.salt,PV.doc.it||PV_IT);renderKeys()}});
  el.addEventListener('click',async e=>{const b=e.target.closest('button');if(b&&b.id==='pvBio'&&!PV.key)return pvBioUnlock(b);if(!b||!PV.key)return;
    if(b.id==='pvBioO'){PV.bioOn=true;renderKeys();const i=$('pvBioP');i&&i.focus();return}if(b.id==='pvBioX'){PV.bioOn=false;return renderKeys()}
    if(b.id==='pvBioOff'){localStorage.removeItem(PV_BK);return renderKeys()}
    if(b.dataset.cp!==undefined)return pvCopy(b.dataset.cp,b);
    if(b.dataset.gen){b.closest('form').elements.pw.value=pvGen();return}
    if(b.id==='pvLock'||b.id==='pvLock2'){const c=el.querySelector('.pv-crt');if(FX&&c){c.classList.add('pv-off');setTimeout(pvLock,380)}else pvLock();return}
    if(b.dataset.op){PV.open=PV.open===b.dataset.op?null:b.dataset.op;PV.rv=null;return renderKeys()}
    if(b.dataset.rv){PV.rv=PV.rv===b.dataset.rv?null:b.dataset.rv;return renderKeys()}
    if(b.id==='pvAdd'){PV.edit='new';renderKeys();const f=el.querySelector('[data-fid="new"] [name=name]');f&&f.focus();return}
    if(b.dataset.ed){PV.edit=b.dataset.ed;return renderKeys()}
    if(b.dataset.x){PV.edit=null;return renderKeys()}
    if(b.dataset.del){if(!b.dataset.arm){b.dataset.arm=1;b.textContent='Sure?';return}PV.items=PV.items.filter(x=>x.id!==b.dataset.del);PV.edit=null;await pvSeal(PV.key,PV.doc.salt,PV.doc.it||PV_IT);return renderKeys()}
    if(b.id==='pvChgO'){PV.chg=true;return renderKeys()}if(b.id==='pvChgX'){PV.chg=false;return renderKeys()}});
  el.addEventListener('input',e=>{if(e.target.id!=='pvQ')return;PV.q=e.target.value;const s=e.target.selectionStart;renderKeys();const i=$('pvQ');i.focus();i.setSelectionRange(s,s)});
  ['pointerdown','keydown'].forEach(t=>document.addEventListener(t,()=>{if(PV.key)pvPoke()},{passive:true}));
  setInterval(pvTick,1000);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)PV.hid=Date.now();else if(PV.key&&Date.now()-PV.hid>PV_BG)pvLock()})}
watch('tools/keys',d=>{if(!d)return;const same=PV.doc&&PV.doc.salt===d.salt;PV.doc=d;if(!PV.key)return;if(!same)return pvLock();
  pvOpen(d,PV.key).then(items=>{PV.items=items;if(!PV.edit&&!PV.chg&&cur==='tools'&&TOOLV==='keys')renderKeys()}).catch(pvLock)});
