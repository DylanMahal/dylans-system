/* ================= FOOD LIBRARY: bundled UK products, forgiving search, barcode memory =================
   foodsuk.json rows: [code,name,brand,kcal,p,c,f,fibre,sugar,sodium mg,serving label,serving g,image] per 100 g/ml,
   built from Open Food Facts (ODbL). It loads the first time you add food, then works offline.
   FLIB.codes {barcode: food} remembers barcodes linked by hand, so a scan that failed once works next time.
   fseen (this device) remembers online products you opened, so they show up offline too. */
let FUK=null,FUKP=null,FUKC=new Map(),fIdx=null;const fTC=new WeakMap();
const fTk=f=>{let v=fTC.get(f);if(!v){const t=fToks(f.n+' '+(f.b||''));v={t,s:' '+t.join(' ')+' '};fTC.set(f,v)}return v};
/* product quality: sold in the UK (50… codes), then the rest of Europe; with brand, photo and serving size */
const fQual=(c,b,img,sv)=>(/^50/.test(c)?.8:/^(3|4|5[3-9]|7[0-6]|8[0-7]|9[01])/.test(c)||c.length===8?.2:-.6)+(b?.3:0)+(img?.3:0)+(sv?.2:0);
const fCodeKey=c=>String(c||'').replace(/\D/g,'').replace(/^0+/,'');
const offImgU=(c,s)=>{if(!s)return '';const p=c.length>8?c.replace(/^(\d{3})(\d{3})(\d{3})(\d+)$/,'$1/$2/$3/$4'):c;return `https://images.openfoodfacts.org/images/products/${p}/front_${s}.200.jpg`};
function fukLoad(){return FUKP||(FUKP=fetch('foodsuk.json').then(r=>r.ok?r.json():[]).catch(()=>[]).then(rows=>{
  if(!rows.length){FUKP=null;return FUK||[]}
  FUKC=new Map();FUK=rows.map(r=>{const sv=[];if(r[11]>0)sv.push([r[10]||'serving',r[11]]);sv.push(['100 g',100]);
    const f={id:'off'+r[0],code:r[0],n:r[1],b:r[2],k:r[3],p:r[4],c:r[5],f:r[6],fi:r[7],su:r[8],na:r[9],sv,img:offImgU(r[0],r[12]),src:'off',qb:fQual(r[0],r[2],r[12],r[11])};FUKC.set(fCodeKey(r[0]),f);return f});
  fIdx=null;return FUK}))}

/* ---- text matching: accents, plurals, apostrophes, common UK nicknames, and one or two typos ---- */
const fNorm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/&/g,' and ').replace(/['’`]/g,'').replace(/[^a-z0-9%]+/g,' ').trim();
const fToks=s=>fNorm(s).split(' ').filter(Boolean);
const fStem=t=>t.length>4&&/[^s]es$/.test(t)?t.slice(0,-2):t.length>3&&/[^s]s$/.test(t)?t.slice(0,-1):t;
const FSYN={coke:['coca cola','cola'],cola:['coke'],yogurt:['yoghurt'],yoghurt:['yogurt'],yogurts:['yoghurt'],choc:['chocolate'],chocolate:['choc'],
  maccies:['mcdonalds'],maccas:['mcdonalds'],mcds:['mcdonalds'],mcdonald:['mcdonalds'],oj:['orange juice'],pb:['peanut butter'],redbull:['red bull'],
  sf:['sugar free','zero'],sugarfree:['sugar free','zero'],zero:['sugar free','no sugar','sugarfree'],diet:['zero','light'],lite:['light'],light:['lite'],
  fries:['chips'],chips:['fries','crisps'],crisps:['chips'],eggplant:['aubergine'],zucchini:['courgette'],shrimp:['prawn'],prawn:['shrimp'],ground:['mince'],
  sarnie:['sandwich'],butty:['sandwich'],sandwhich:['sandwich'],brekkie:['breakfast'],veg:['vegetable'],veggie:['vegetable','vegetarian'],mozz:['mozzarella'],
  pepsimax:['pepsi max'],drpepper:['dr pepper'],kitkat:['kit kat'],ms:['m and s','marks'],coop:['co op'],sainsbury:['sainsburys'],tescos:['tesco'],
  bev:['drink'],nandos:['nando'],kfc:['kentucky'],choco:['chocolate'],protien:['protein'],brocolli:['broccoli'],brocoli:['broccoli'],
  whey:['protein'],pud:['pudding'],sausie:['sausage'],sammie:['sandwich'],spag:['spaghetti'],bol:['bolognese']};
function fOSA(a,b,max){const la=a.length,lb=b.length;if(Math.abs(la-lb)>max)return max+1;let p2=null,p=[...Array(lb+1).keys()];
  for(let i=1;i<=la;i++){const c=[i];let lo=i;for(let j=1;j<=lb;j++){let v=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));
    if(p2&&i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])v=Math.min(v,p2[j-2]+1);c[j]=v;if(v<lo)lo=v}
    if(lo>max)return max+1;p2=p;p=c}return p[lb]}
/* how well one query word matches one word of a food: 3 exact, 2.4 same stem, 2 starts with, 1 a typo away */
function fTokScore(q,t){if(q===t)return 3;const qs=fStem(q);if(qs===fStem(t))return 2.8;if(q.length>1&&t.startsWith(q))return 2;if(qs.length>2&&t.startsWith(qs))return 1.8;
  if(q.length<4)return 0;const mx=q.length>=7?2:1;if(fOSA(q,t,mx)<=mx||(t.length>q.length&&fOSA(q,t.slice(0,q.length),mx)<=mx))return 1;return 0}
/* each word also accepts its synonyms and the word glued to its neighbour (sugar free = sugarfree, kit kat = kitkat) */
function fQuery(q){const toks=fToks(q).slice(0,8);return {raw:fNorm(q),n:toks.length,toks:toks.map((t,i)=>({t,alts:[...(FSYN[t]||[]).map(fNorm),i?toks[i-1]+t:'',toks[i+1]?t+toks[i+1]:''].filter(Boolean)}))}}
/* score a food against the query; null when some query word matches nothing in its name or brand */
function fScore(Q,f,memo){const {t:toks,s:str}=fTk(f);let s=0;
  for(const {t,alts} of Q.toks){let best=0;const m=memo.get(t)||(memo.set(t,new Map()),memo.get(t));
    for(const w of toks){let v=m.get(w);if(v===undefined){v=fTokScore(t,w);m.set(w,v)}if(v>best)best=v;if(best===3)break}
    if(best<3)for(const a of alts){if(a.includes(' ')?str.includes(' '+a+' '):toks.some(w=>w===a||a.length>4&&w.startsWith(a))){best=3;break}}
    if(!best)return null;s+=best}
  const nm=fNorm(f.n);if(nm===Q.raw)s+=f.src!=='off'?3:Q.n>1?2.5:.8;else if(nm.startsWith(Q.raw))s+=1.5;else if(str.includes(' '+Q.raw+' '))s+=1;
  return s-Math.min(toks.length,14)*.06+(f.qb||0)}
const fDupKey=f=>fNorm(f.n)+'|'+fNorm(f.b)+'|'+Math.round((+f.k||0)/20);

/* spelling fixes for the online search, taken from words the library knows */
function fVocab(){if(fIdx)return fIdx;const V=new Map();for(const f of [...(FGEN||[]),...(FUK||[])])for(const w of fTk(f).t)V.set(w,(V.get(w)||0)+1);return fIdx=V}
function fCorrect(q){const V=fVocab();let ch=false;const out=fToks(q).map(t=>{if(t.length<4||V.has(t)||/\d/.test(t)||FSYN[t])return t;const mx=t.length>=7?2:1;let best=null,bd=9,bn=0;
  for(const [w,n] of V){if(Math.abs(w.length-t.length)>mx||w[0]!==t[0]&&w[1]!==t[1])continue;const d=fOSA(t,w,mx);if(d<=mx&&(d<bd||d===bd&&n>bn)){best=w;bd=d;bn=n}}
  if(best){ch=true;return best}return t});return ch?out.join(' '):null}

/* the device's own memory of products opened from online results or scans */
const fSeenL=()=>LS.get('fseen')||[];
function fSeen(f){if(!f||f.src!=='off')return;const keep={id:f.id,n:f.n,b:f.b||'',k:f.k,p:f.p,c:f.c,f:f.f,fi:f.fi||0,su:f.su||0,na:f.na||0,sv:f.sv,img:f.img||'',code:f.code||'',src:'off'};
  LS.set('fseen',[keep,...fSeenL().filter(z=>z.id!==f.id)].slice(0,300))}

/* direct Open Food Facts text search, UK products first: only used when the app's own search proxy fails or finds little */
async function offDirectSearch(q,uk=true){try{const ac=new AbortController();const t=setTimeout(()=>ac.abort(),9000);
  const r=await fetch(`https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=30&fields=${OFFF}`+(uk?'&tagtype_0=countries&tag_contains_0=contains&tag_0=united-kingdom':''),{signal:ac.signal});
  clearTimeout(t);if(!r.ok)return null;const j=await r.json();return j.products||[]}catch(e){return null}}
const fUKCode=c=>{c=String(c||'');return /^50\d{11}$/.test(c)||c.length===8?2:/^0\d{12}$|^\d{12}$/.test(c)?-2:0};

async function fSearch(q,meal,box){const my=++fSeq;const res=()=>box||$('fRes');if(!res())return;
  if(/^\d{8,14}$/.test(q.replace(/\s/g,''))){res().innerHTML='<div class="flab">looking up barcode…</div>';const {f}=await fByCode(q.replace(/\s/g,''));if(my!==fSeq||!res())return;
    res().innerHTML=f?fRow(f):'<div class="dim fempty">No product with that barcode yet</div>';return}
  if(!FUK)res().innerHTML='<div class="flab">searching…</div>';await fukLoad();if(my!==fSeq||!res())return;
  const Q=fQuery(q),memo=new Map(),seen=new Set(),dup=new Set(),scored=[];
  const add=(f,bonus)=>{if(!f||seen.has(f.id))return;seen.add(f.id);const s=fScore(Q,f,memo);if(s!=null)scored.push([s+bonus,f])};
  FLIB.custom.forEach(f=>add(f,FLIB.fav[f.id]?9:6));FLIB.recent.forEach(f=>add(f,(FLIB.fav[f.id]?9:3)+Math.min(f.cnt||0,12)*.3));
  Object.values(FLIB.codes||{}).forEach(f=>add(f,2.5));fSeenL().forEach(f=>add(f,1.5));(FGEN||[]).forEach(f=>add(f,3));(FUK||[]).forEach(f=>add(f,0));
  scored.sort((a,b)=>b[0]-a[0]);const loc=[];for(const [,f] of scored){const k=fDupKey(f);if(dup.has(k))continue;dup.add(k);loc.push(f);if(loc.length>=40)break}
  res().innerHTML=(loc.length?loc.map(fRow).join(''):'')+'<div class="flab" id="fOnl">searching online…</div>';
  /* online: the query as typed, plus a spelling-fixed version when a word looks misspelt */
  const corr=fCorrect(q);const calls=[offCall({q})];if(corr)calls.push(offCall({q:corr}));
  let got=await Promise.all(calls);let items=got.every(x=>x===null)?null:got.flatMap(x=>x||[]);
  if(my!==fSeq||!res())return;
  if(items===null||items.length<4){const d=await offDirectSearch(corr||q);if(my!==fSeq||!res())return;if(d&&d.length)items=(items||[]).concat(d)}
  const lab=res().querySelector('#fOnl');if(!lab)return;
  try{const Qc=corr?fQuery(corr):Q,on=[];
    for(const it of items||[]){const f=offToFood(it);if(!f||seen.has(f.id))continue;seen.add(f.id);const s=fScore(Qc,f,new Map());
      on.push([(s==null?-6:s)+fUKCode(f.code)+(f.img?.3:0),f])}
    on.sort((a,b)=>b[0]-a[0]);const out=[];for(const [,f] of on){const k=fDupKey(f);if(dup.has(k))continue;dup.add(k);out.push(f);if(out.length>=30)break}
    lab.outerHTML=items===null&&!out.length?(loc.length?'<div class="dim fempty">Online search is offline, showing saved foods</div>':'<div class="dim fempty">Search is offline</div>')
      :out.length?`<div class="flab">${corr?'online results for '+esc(corr):'from Open Food Facts'}</div>`+out.map(fRow).join('')
      :(loc.length?'':'<div class="dim fempty">Nothing found. Try fewer words, or scan the barcode</div>')}
  catch(e){const l=res().querySelector('#fOnl');if(l)l.outerHTML='<div class="dim fempty">Online search hit an error, try again</div>'}}

/* ---- barcodes ---- */
function upcE2A(e){if(!/^[01]\d{7}$/.test(e))return null;const d=e.slice(1,7),l=d[5];
  const m=l<'3'?d.slice(0,2)+l+'0000'+d.slice(2,5):l==='3'?d.slice(0,3)+'00000'+d.slice(3,5):l==='4'?d.slice(0,4)+'00000'+d[4]:d.slice(0,5)+'0000'+l;return e[0]+m+e[7]}
/* every source at once (the proxy and each spelling of the code straight from Open Food Facts); the first with nutrition wins */
function fOnlineCode(vs){return new Promise(res=>{let left=vs.length+1,done=false,raw=null;
  const fin=x=>{if(done)return;if(x){const f=offToFood(x);if(f){done=true;res({f,raw:x});return}raw=raw||x}if(--left===0)res({f:null,raw})};
  offCall({code:vs[0]}).then(it=>fin(it&&it[0]?{...it[0],code:it[0].code||vs[0]}:null),()=>fin(null));
  vs.forEach(v=>offDirect(v).then(fin,()=>fin(null)))})}
async function fByCode(code){code=String(code).replace(/\D/g,'');const e=upcE2A(code);
  const vs=[...new Set([code,code.padStart(13,'0'),code.replace(/^0+/,''),code.length===12?'0'+code:'',e,e?e.padStart(13,'0'):''].filter(v=>v&&v.length>=8))];
  const keys=new Set(vs.map(fCodeKey));const has=f=>f&&f.code&&keys.has(fCodeKey(f.code));
  const codes=FLIB.codes||{};let f=FLIB.custom.find(has)||[...keys].map(k=>codes[k]).find(Boolean)||FLIB.recent.find(has)||fSeenL().find(has);
  if(f)return {f};await fukLoad();f=[...keys].map(k=>FUKC.get(k)).find(Boolean);if(f)return {f};
  return fOnlineCode(vs)}
/* link a barcode to a food picked by hand, synced with the rest of the food library */
function fLink(code,f){const k=fCodeKey(code);if(!k||!f)return;FLIB.codes=FLIB.codes||{};
  FLIB.codes[k]={id:f.fid||f.id,n:f.n,b:f.b||'',k:f.k,p:f.p,c:f.c,f:f.f,fi:f.fi||0,su:f.su||0,na:f.na||0,sv:f.sv,img:f.img&&f.img.length<400?f.img:'',code:String(code),src:f.src||''};saveLib()}
/* scan found nothing usable: search right there, and whatever you pick gets linked to the barcode */
function fScanMiss(meal,code,raw){const sb=$('sheetBody');const sc=sb.querySelector('.fscan');if(sc)sc.style.display='none';
  const nm=raw?offStr(raw.product_name_en||raw.product_name).trim():'',br=raw?offStr(raw.brands).split(',')[0].replace(/^[a-z]{2}:/,'').trim():'';
  const pre=[br&&!fNorm(nm).includes(fNorm(br))?br:'',nm].filter(Boolean).join(' ');
  $('fsMsg').innerHTML=(raw?'Found the barcode, but it has no nutrition info yet.':'That barcode isn’t in any database yet.')+' Search for it below and pick the match, it’ll be linked to this barcode for next time.';
  const box=document.createElement('div');box.innerHTML=`<div class="fsearch" style="margin-top:10px"><input class="inp" id="fQ" placeholder="Search foods & brands…" autocomplete="off" enterkeyhint="search" value="${esc(pre)}"></div>
    <div class="row" style="gap:6px;margin:8px 0"><button class="iconbtn" type="button" id="fsNew">+ Create food</button><button class="iconbtn" type="button" id="fQuick">+ Quick add</button></div><div id="fRes" class="fres"></div>`;
  sb.appendChild(box);const run=()=>{const q=$('fQ').value.trim();if(q)fSearch(q,meal);else $('fRes').innerHTML=''};run();
  sb.oninput=e=>{if(e.target.id==='fQ'){clearTimeout(fScanMiss.t);fScanMiss.t=setTimeout(run,250)}};
  sb.onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.id==='fsNew')return fCreate(meal,{code,n:nm,b:br});if(b.id==='fQuick')return fQuickAdd(meal);
    if(b.dataset.fpick){const f=fFind(b.dataset.fpick);if(!f)return;fLink(code,f);fSeen(f);fPortion(f,{meal,isNew:true})}}}
