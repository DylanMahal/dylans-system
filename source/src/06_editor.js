/* ================= EDITOR MODAL ================= */
let mCfg=null;
function openEditor(cfg){
  mCfg=cfg;$('mTitle').textContent=cfg.title.split(/\s·\s| /)[0];
  $('mForm').innerHTML=cfg.fields.map(f=>{const v=cfg.values[f.k];const id='f_'+f.k;
    let inp;
    if(f.type==='select')inp=`<select id="${id}">${f.options.map(o=>`<option ${String(o)===String(v??'')?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
    else if(f.type==='bool')inp=`<select id="${id}"><option value="1" ${v?'selected':''}>Yes</option><option value="0" ${!v?'selected':''}>No</option></select>`;
    else if(f.type==='area')inp=`<textarea id="${id}">${esc(v??'')}</textarea>`;
    else inp=`<input id="${id}" type="${f.type==='num'?'text':'text'}" ${f.type==='num'?'inputmode="decimal"':''} value="${esc(v??'')}" ${f.ph?`placeholder="${esc(f.ph)}"`:''}>`;
    if(f.type==='num'&&/£/.test(f.label||''))inp=`<span class="curw">${inp}<button type="button" class="curb" data-cur="${id}" aria-label="switch £ / $">£</button></span>`;
    return `<label for="${id}">${esc(f.label||f.k)}</label>${inp}`}).join('')+
    (cfg.extra||'')+(cfg.hint?`<div class="hint2">${esc(cfg.hint)}</div>`:'')+
    `<div class="mf">${cfg.onDelete?'<button class="btn d" type="button" id="mDel">Delete</button>':''}${cfg.onRevert?'<button class="btn" type="button" id="mRev">Undo my edits</button>':''}<span class="sp"></span><button class="btn" type="button" id="mCan">Cancel</button><button class="btn p" type="submit">Save</button></div>`;
  $('modal').classList.add('on');
  const first=$('mForm').querySelector('input,select,textarea');first&&first.focus();
  if(cfg.onDelete)$('mDel').onclick=()=>{cfg.onDelete();closeModal();glitchAll()};
  if(cfg.onRevert)$('mRev').onclick=()=>{cfg.onRevert();closeModal();glitchAll()};
  $('mCan').onclick=closeModal;
}
function closeModal(){$('modal').classList.remove('on');mCfg=null}
$('mX').onclick=closeModal;$('modal').onclick=e=>{if(e.target===$('modal'))closeModal()};
$('mForm').onsubmit=e=>{e.preventDefault();if(!mCfg)return;const vals={};
  for(const f of mCfg.fields){const el=$('f_'+f.k);let v=el.value;if(f.type==='bool')v=v==='1';else if(f.type==='num'){v=v.trim();const cb=document.querySelector(`[data-cur="f_${f.k}"]`);const u=parseUsd(v);if(u!=null)v=u;else if(cb&&cb.textContent==='$'&&v!==''&&isFinite(+v))v=usd2gbp(+v);else v=v===''?null:(isFinite(+v)?+v:v)}else{v=v.trim()===''?null:v}vals[f.k]=v}
  const changed={};for(const f of mCfg.fields){if(JSON.stringify(vals[f.k]??null)!==JSON.stringify(mCfg.values[f.k]??null))changed[f.k]=vals[f.k]}
  /* say what is missing beside the field, and keep the form open */
  $('mForm').querySelectorAll('.fmsg').forEach(x=>x.remove());const nm=mCfg.isNew&&mCfg.fields.find(f=>(f.k==='name'||f.k==='item')&&!/optional/.test(f.label||'')&&!vals[f.k]);const bad=nm?[nm.k,'Give it a name first']:mCfg.check&&mCfg.check(vals);if(bad){fieldMsg($('f_'+bad[0]),bad[1]);return}
  const cfg=mCfg;const ex=cfg.onExtra?cfg.readExtra():null;closeModal();if(Object.keys(changed).length||cfg.isNew)cfg.onSave(vals,changed);if(cfg.onExtra)cfg.onExtra(ex);
  const sub=$('main');burst(innerWidth/2,innerHeight/3,30);glitchAll()};

const F_PLAN=[{k:'time',label:'time',ph:'HH:MM'},{k:'item',label:'item'},{k:'type',type:'select',options:TYPES},{k:'dose'},{k:'route'},{k:'sched',label:'schedule / days',ph:'Daily, Mon–Fri, Tue and Thu'},{k:'notes',type:'area'},{k:'caution',label:'cautions',type:'area'}];
const F_EXTRA=[{k:'item'},{k:'type',type:'select',options:[''].concat(TYPES)},{k:'dose'},{k:'route'},{k:'sched',label:'schedule'},{k:'notes',type:'area'},{k:'caution',label:'cautions',type:'area'}];
const F_STACK=[{k:'name'},{k:'cat',label:'category',type:'select',options:STACK_CATS},{k:'dose'},{k:'route'},{k:'sched',label:'schedule'},{k:'notes',type:'area'},{k:'price',label:'pack price £',type:'num',ph:'or "owned"'},{k:'units',label:'units / pack',type:'num'},{k:'perweek',label:'used / week',type:'num'},{k:'inb',label:'count in live budget',type:'bool'},{k:'src',label:'source'}];
const F_EXP=[{k:'name'},{k:'cat',label:'category',type:'select',options:EXP_CATS},{k:'prov',label:'provider'},{k:'freq',label:'frequency',type:'select',options:FREQ_OPTS},{k:'per',label:'cost / payment £',type:'num'},{k:'day',label:'payment day'},{k:'method',label:'method'},{k:'notes'},{k:'inb',label:'in budget',type:'bool'}];
const F_TGT=[{k:'item',label:'target'},{k:'goal',label:'times per week',type:'num'},{k:'notes',label:'detail',type:'area'}];
function pick(o,fields){const r={};fields.forEach(f=>r[f.k]=o[f.k]??null);return r}
function pctSel(on,w){return `<label for="f_pct">counts toward day %</label><select id="f_pct"><option value="1" ${on?'selected':''}>Yes</option><option value="0" ${on?'':'selected'}>No</option></select><label for="f_w">weight in day % (1–100)</label><input id="f_w" type="number" inputmode="numeric" min="1" max="100" step="1" value="${w||10}"><div class="hint2">Default 10</div>`}
function editPlanItem(kind,it){const pre=kind==='weekday'?'wd':'we';let nt=it;/* the % settings are keyed by time + name, so they are copied across when either changes; the old key keeps its own for undo */
  const lead=(typeof NITEMS!=='undefined'&&NITEMS.m[it.key]!=null)?NITEMS.m[it.key]:'';
  openEditor({title:`edit ${kind==='weekday'?'weekday plan':'weekend plan'}${it.row?' row '+it.row:''}`,fields:F_PLAN,values:pick(it,F_PLAN),
    extra:`<label for="f_notify">🔔 notification</label><select id="f_notify"><option value="" ${lead===''?'selected':''}>Off</option>${[0,5,10,15,30,60].map(m=>`<option value="${m}" ${lead===m?'selected':''}>${m?m+' min before':'at the time'}</option>`).join('')}</select><label for="f_ln">pair with its other time (tick both, counts once)</label><select id="f_ln"><option value="0" ${isLinked(it)?'':'selected'}>No</option><option value="1" ${isLinked(it)?'selected':''}>Yes</option></select>${pctSel(!noPct(it),pctW(it))}${it.t==null?'<div class="hint2">Add a time to get a notification</div>':''}`,
    readExtra:()=>({n:$('f_notify').value,c:$('f_pct').value,w:$('f_w').value,ln:$('f_ln').value}),onExtra:v=>{if(isLinked(nt)!==(v.ln==='1'))setLinked(nt,v.ln==='1');if(typeof setItemNotify==='function')setItemNotify(it.key,v.n===''?null:+v.n);setNoPct(nt,v.c==='0');setPctW(nt,v.w)},
    onSave:(v,ch)=>{nt={tk:pre+'|'+(v.time||'')+'|'+v.item,item:v.item};patch(it.key,it.isNew?v:ch)},onDelete:()=>{if(it.isNew)dropPatch(it.key);else patch(it.key,{_del:true})},onRevert:it.edited&&!it.isNew?()=>dropPatch(it.key):null})}
function addPlanItem(kind,block){const pre=kind==='weekday'?'wd':'we';const nk=`${pre}:n:${rid()}`;let addV=null;const b=M.plans[kind].find(x=>x.row===block);
  openEditor({title:`add to ${b?b.short.toLowerCase():'block'}`,fields:F_PLAN,values:{time:b?fmtM(b.s):'',type:'Task',sched:'Daily'},isNew:true,
    extra:pctSel(true,10),readExtra:()=>({c:$('f_pct').value,w:$('f_w').value}),onExtra:x=>{if(!addV)return;const tk={tk:pre+'|'+(addV.time||'')+'|'+addV.item};if(x.c==='0')setNoPct(tk,true);setPctW(tk,x.w)},
    onSave:v=>{addV=v;patch(nk,{...v,_new:true},{block,kind})}})}
function editExtra(kind,r){const pre=kind==='weekday'?'wx':'ex';const isT=/^DAILY TARGETS/.test(r.sec||'');const F=isT?F_TGT:F_EXTRA;
  openEditor({title:`edit ${(r.sec||'').split(/[–(]/)[0].trim().toLowerCase()}${r.row?' row '+r.row:''}`,fields:F,values:pick(r,F),
    onSave:(v,ch)=>patch(r.key,r.isNew?v:ch),onDelete:()=>{if(r.isNew)dropPatch(r.key);else patch(r.key,{_del:true})},onRevert:r.edited&&!r.isNew?()=>dropPatch(r.key):null})}
function addExtra(kind,sec){const pre=kind==='weekday'?'wx':'ex';const isT=/^DAILY TARGETS/.test(sec);const F=isT?F_TGT:F_EXTRA;
  openEditor({title:'add '+sec.split(/[–(]/)[0].trim().toLowerCase(),fields:F,values:{},isNew:true,onSave:v=>patch(`${pre}:n:${rid()}`,{...v,_new:true,sec},{sec,kind})})}
function editStack(s){openEditor({title:`edit Stack${s.row?' row '+s.row:''}`,fields:F_STACK,values:pick(s,F_STACK),hint:'Monthly cost is worked out from pack price ÷ units × used per week, the same as the sheet.',
  onSave:(v,ch)=>{patch(s.key,s.isNew?v:ch);closeDrawer()},onDelete:()=>{if(s.isNew)dropPatch(s.key);else patch(s.key,{_del:true});closeDrawer()},onRevert:s.edited&&!s.isNew?()=>{dropPatch(s.key);closeDrawer()}:null})}
function addStack(){openEditor({title:'add '+LW('item','item'),fields:F_STACK,values:{cat:'Supplements',route:'Oral',sched:'Daily',inb:true},isNew:true,onSave:v=>patch('st:n:'+rid(),{...v,_new:true},{cat:v.cat})})}
function editExp(e){openEditor({title:`edit Expenses${e.row?' row '+e.row:''}`,fields:F_EXP,values:pick(e,F_EXP),
  onSave:(v,ch)=>patch(e.key,e.isNew?v:ch),onDelete:()=>{if(e.isNew)dropPatch(e.key);else patch(e.key,{_del:true})},onRevert:e.edited&&!e.isNew?()=>dropPatch(e.key):null})}
function addExp(cat){openEditor({title:'add '+(cat||'bill').toLowerCase(),fields:F_EXP,values:{cat:cat||'Subscriptions',freq:'Monthly',inb:true},isNew:true,onSave:v=>patch('xp:n:'+rid(),{...v,_new:true},{cat:v.cat})})}
function editIncome(){openEditor({title:'edit income (Expenses Summary B15–B16)',fields:[{k:'hours',label:'hours / month',type:'num'},{k:'take',label:'take-home £',type:'num'}],values:{hours:M.inc.hours,take:M.inc.take},onSave:(v)=>patch('inc:',{hours:v.hours,take:v.take})})}


/* £ / $ toggle on money fields: in $ mode the field shows a live £ preview and saves as £ */
$('mForm').addEventListener('click',e=>{const b=e.target.closest('[data-cur]');if(!b)return;e.preventDefault();b.textContent=b.textContent==='£'?'$':'£';b.classList.toggle('usd',b.textContent==='$');FXR.get();curHint(b)});
$('mForm').addEventListener('input',e=>{const b=e.target.closest('.curw');if(b)curHint(b.querySelector('[data-cur]'))});
function curHint(b){const w=b.closest('.curw'),i=w.querySelector('input');let h=w.querySelector('.curh');if(!h){h=document.createElement('div');h.className='curh dim';w.appendChild(h)}
  const v=i.value.trim(),u=parseUsd(v);const g=u!=null?u:(b.textContent==='$'&&v!==''&&isFinite(+v)?usd2gbp(+v):null);h.textContent=g!=null?`= ${gbp(g,2)} (rate ${FXR.r.toFixed(3)})`:''}
