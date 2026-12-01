/* ================= MEDIA — music reviews (Musicboard / Letterboxd style) =================
   Its own shelf: nothing is "in progress" or "planned"; everything here has been listened to and is being reviewed.
   doc media/music = {items:{key:{key,type:'album'|'song',id,title,artist,year,img,rating(0.5–5),review,d,fav,tracks:[{n,t}],top:[n]}}}
   search and tracklists come from the iTunes Search API (public, no key). styles: .mu-* in style3.css */
let MUREV={items:{}},musicLoaded=false,MUV=LS.get('muv')||'albums',MUSORT=LS.get('musort')||'recent';
async function loadMusic(){if(musicLoaded)return;try{const d=await load('media/music');if(d)MUREV={items:{},...d}}catch(e){}musicLoaded=true}
watch('media/music',d=>{if(d){MUREV={items:{},...d};if(cur==='media'&&MEDIAK==='music')renderMusic()}});
const muSave=()=>{save('media/music',MUREV);if(cur==='media'&&MEDIAK==='music')renderMusic()};
const muArt=(u,px)=>String(u||'').replace(/\/\d+x\d+bb\./,`/${px}x${px}bb.`).replace(/\/\d+x\d+-000000-/,`/${px}x${px}-000000-`);
/* Deezer has the best search ranking but no CORS, only JSONP; iTunes is the fallback */
let muJN=0;function muJsonp(path){return new Promise((res,rej)=>{const cb='__mu'+(++muJN)+Date.now().toString(36);const s=document.createElement('script');
  const done=()=>{try{delete window[cb]}catch(_){}s.remove()};const t=setTimeout(()=>{done();rej(new Error('timeout'))},7000);
  window[cb]=d=>{clearTimeout(t);done();d&&d.error?rej(new Error('deezer')):res(d)};s.onerror=()=>{clearTimeout(t);done();rej(new Error('deezer'))};
  s.src='https://api.deezer.com/'+path+(path.includes('?')?'&':'?')+'output=jsonp&callback='+cb;document.head.appendChild(s)})}
async function muFind(type,q){
  try{const d=await muJsonp('search/'+(type==='album'?'album':'track')+'?limit=25&q='+encodeURIComponent(q));
    return (d.data||[]).map(r=>type==='album'?{src:'dz',id:String(r.id),title:r.title,artist:r.artist&&r.artist.name,img:r.cover_xl||r.cover_big||'',year:null}
      :{src:'dz',id:String(r.id),title:r.title,artist:r.artist&&r.artist.name,img:(r.album&&(r.album.cover_xl||r.album.cover_big))||'',album:r.album&&r.album.title,albumId:r.album&&r.album.id,year:null})}
  catch(e){const j=await mfetch('https://itunes.apple.com/search?country=gb&media=music&limit=25&entity='+(type==='album'?'album':'song')+'&term='+encodeURIComponent(q));
    return (j.results||[]).filter(r=>type==='album'?r.collectionId:r.trackId).map(r=>({src:'it',id:String(type==='album'?r.collectionId:r.trackId),title:type==='album'?r.collectionName:r.trackName,artist:r.artistName,img:r.artworkUrl100||'',album:type==='song'?r.collectionName:'',year:r.releaseDate?+String(r.releaseDate).slice(0,4):null}))}}
const muList=t=>Object.values(MUREV.items).filter(x=>x.type===t);
/* stars as glyphs: full, half, empty */
function muStars(v,cls='mu-st'){if(v==null||v==='')return '';let h='';for(let i=1;i<=5;i++)h+=v>=i?'<i class="f">★</i>':v>=i-.5?'<i class="h">★</i>':'<i>★</i>';return `<span class="${cls}" aria-label="${v} of 5">${h}</span>`}
/* a tappable / draggable half-star rating */
function muRateCtl(v){return `<div class="mu-rate" id="muRate" data-v="${v??''}">${[1,2,3,4,5].map(i=>`<i data-i="${i}">★</i>`).join('')}<b class="mu-rv">${v?(+v).toFixed(1):''}</b></div>`}
function muRateBind(on){const box=$('muRate');if(!box)return;const stars=[...box.querySelectorAll('i')];
  const paint=v=>{stars.forEach((s,k)=>s.className=v>=k+1?'f':v>=k+.5?'h':'');box.querySelector('.mu-rv').textContent=v?v.toFixed(1):'';box.dataset.v=v||''};
  paint(+box.dataset.v||0);
  const at=x=>{const r=stars[0].getBoundingClientRect(),R=stars[4].getBoundingClientRect();const p=Math.min(1,Math.max(0,(x-r.left)/(R.right-r.left)));return Math.max(.5,Math.ceil(p*10)/2)};
  let down=false;
  box.addEventListener('pointerdown',e=>{if(!e.target.closest('i'))return;down=true;box.setPointerCapture(e.pointerId);const v=at(e.clientX);paint(v)});
  box.addEventListener('pointermove',e=>{if(down)paint(at(e.clientX))});
  box.addEventListener('pointerup',()=>{if(!down)return;down=false;on(+box.dataset.v||null);try{navigator.vibrate&&navigator.vibrate(8)}catch(_){}})}

function renderMusic(){const el=$('v-media-body');if(!el)return;if(!musicLoaded){loadMusic().then(renderMusic);return}
  const tabs=[['albums','Albums'],['songs','Songs'],['stats','Stats']];
  el.innerHTML=`<div class="mu"><div class="mu-top"><div class="seg" id="muSeg">${tabs.map(([k,l])=>`<button type="button" data-muv="${k}" aria-pressed="${MUV===k}">${l}</button>`).join('')}</div>
    <button class="btn p" type="button" id="muAdd">+ Review</button></div><div id="muBody"></div></div>`;
  $('muSeg').onclick=e=>{const b=e.target.closest('[data-muv]');if(b){MUV=b.dataset.muv;LS.set('muv',MUV);renderMusic()}};
  $('muAdd').onclick=()=>muSearch(MUV==='songs'?'song':'album');
  (MUV==='stats'?muStats:muShelf)(MUV==='songs'?'song':'album')}

function muSorted(t){const L=muList(t);return MUSORT==='top'?L.sort((a,b)=>(b.rating||0)-(a.rating||0)||(b.d||'').localeCompare(a.d||'')):L.sort((a,b)=>(b.d||'').localeCompare(a.d||''))}
function muShelf(t){const L=muSorted(t),B=$('muBody');
  const sort=`<div class="mu-sort">${[['recent','Recent'],['top','Top rated']].map(([k,l])=>`<button type="button" data-musort="${k}" aria-pressed="${MUSORT===k}">${l}</button>`).join('')}<span>${L.length}</span></div>`;
  if(!L.length){B.innerHTML=`<div class="mu-empty"><b>No ${t==='album'?'albums':'songs'} yet</b><button class="btn" type="button" id="muFirst">Review your first ${t}</button></div>`;$('muFirst').onclick=()=>muSearch(t);return}
  B.innerHTML=sort+(t==='album'
    ?`<div class="mu-grid">${L.map(x=>`<button type="button" class="mu-al" data-mu="${esc(x.key)}"><span class="mu-cv">${x.img?`<img src="${esc(muArt(x.img,400))}" alt="" loading="lazy">`:''}${x.fav?'<i class="mu-fav">♥</i>':''}</span><b>${esc(x.title)}</b><span class="mu-ar">${esc(x.artist)}</span>${muStars(x.rating)}</button>`).join('')}</div>`
    :`<ol class="mu-songs">${L.map((x,i)=>`<li><button type="button" class="mu-sg" data-mu="${esc(x.key)}"><span class="mu-n">${MUSORT==='top'?i+1:''}</span>${x.img?`<img src="${esc(muArt(x.img,120))}" alt="" loading="lazy">`:'<span class="mu-ph"></span>'}<span class="mu-t"><b>${esc(x.title)}</b><span>${esc(x.artist)}</span></span>${x.fav?'<i class="mu-fav s">♥</i>':''}${muStars(x.rating)}</button></li>`).join('')}</ol>`);
  B.onclick=e=>{const s=e.target.closest('[data-musort]');if(s){MUSORT=s.dataset.musort;LS.set('musort',MUSORT);muShelf(t);return}const b=e.target.closest('[data-mu]');if(b)muEntry(b.dataset.mu)}}

function muStats(){const B=$('muBody'),A=muList('album'),S=muList('song'),R=A.concat(S).filter(x=>x.rating);
  if(!A.length&&!S.length){B.innerHTML='<div class="mu-empty"><b>Nothing reviewed yet</b></div>';return}
  const avg=R.length?R.reduce((a,x)=>a+ +x.rating,0)/R.length:0;
  const dist=[.5,1,1.5,2,2.5,3,3.5,4,4.5,5].map(v=>R.filter(x=>+x.rating===v).length),mx=Math.max(1,...dist);
  const ar={};A.concat(S).forEach(x=>{const k=x.artist||'';(ar[k]=ar[k]||{n:0,s:0,c:0}).n++;if(x.rating){ar[k].s+= +x.rating;ar[k].c++}});
  const top=Object.entries(ar).sort((a,b)=>b[1].n-a[1].n||(b[1].s/(b[1].c||1))-(a[1].s/(a[1].c||1))).slice(0,6);
  const best=A.filter(x=>x.rating).sort((a,b)=>b.rating-a.rating).slice(0,6);
  B.innerHTML=`<div class="statcards"><div><span class="dim">Albums</span><b class="num">${A.length}</b></div><div><span class="dim">Songs</span><b class="num">${S.length}</b></div><div><span class="dim">Avg rating</span><b class="num">${avg?avg.toFixed(2):'–'}</b></div><div><span class="dim">Favourites</span><b class="num">${A.concat(S).filter(x=>x.fav).length}</b></div></div>
    <div class="mu-sec">Ratings</div><div class="mu-dist">${dist.map((n,i)=>`<span title="${(i+1)/2}: ${n}"><i style="height:${Math.max(2,n/mx*100)}%"></i></span>`).join('')}</div><div class="mu-dl"><span>½</span><span>★★★★★</span></div>
    ${best.length?`<div class="mu-sec">Highest rated</div><div class="mu-grid sm">${best.map(x=>`<button type="button" class="mu-al" data-mu="${esc(x.key)}"><span class="mu-cv">${x.img?`<img src="${esc(muArt(x.img,300))}" alt="" loading="lazy">`:''}</span>${muStars(x.rating)}</button>`).join('')}</div>`:''}
    <div class="mu-sec">Most reviewed artists</div><ol class="mu-arts">${top.map(([n,v])=>`<li><b>${esc(n)}</b><span class="num">${v.n}</span>${v.c?muStars(Math.round(v.s/v.c*2)/2):''}</li>`).join('')}</ol>`;
  B.onclick=e=>{const b=e.target.closest('[data-mu]');if(b)muEntry(b.dataset.mu)}}

/* ---- search (iTunes) ---- */
function muSearch(t){let type=t||'album',tm=null,seq=0;
  openSheet('review',`<div class="mu-srch"><div class="seg mini" id="muT"><button type="button" data-t="album" aria-pressed="${type==='album'}">Album</button><button type="button" data-t="song" aria-pressed="${type==='song'}">Song</button></div>
    <input class="inp" id="muQ" placeholder="Search" autocomplete="off" enterkeyhint="search"><div id="muRes" class="mu-res"></div></div>`);
  const run=async()=>{const q=$('muQ').value.trim(),my=++seq;if(!q){$('muRes').innerHTML='';return}$('muRes').innerHTML='<div class="mu-load">Searching…</div>';
    try{const seen=new Set(),R=(await muFind(type,q)).filter(r=>{const k=(r.title+'|'+r.artist).toLowerCase();if(seen.has(k))return false;seen.add(k);return true});if(my!==seq)return;
      $('muRes').innerHTML=R.length?R.map((r,i)=>`<button type="button" class="mu-hit" data-r="${i}">${r.img?`<img src="${esc(muArt(r.img,120))}" alt="" loading="lazy">`:'<span class="mu-ph"></span>'}<span><b>${esc(r.title)}</b><span>${esc(r.artist||'')}${r.album&&type==='song'?' '+esc(r.album):''}</span></span></button>`).join(''):'<div class="mu-load">No results</div>';
      $('muRes').onclick=e=>{const b=e.target.closest('[data-r]');if(!b)return;const r=R[+b.dataset.r];const key=(r.src==='dz'?'d':'')+type[0]+r.id;
        if(!MUREV.items[key])MUREV.items[key]={key,type,src:r.src,id:r.id,title:r.title,artist:r.artist||'',year:r.year,img:r.img,album:r.album||'',albumId:r.albumId||null,rating:null,review:'',d:DAYK,fav:false};
        closeSheet();muSave();setTimeout(()=>muEntry(key,true),60)}}
    catch(e){if(my===seq)$('muRes').innerHTML='<div class="mu-load">Search unavailable</div>'}};
  $('muQ').oninput=()=>{clearTimeout(tm);tm=setTimeout(run,300)};
  $('muT').onclick=e=>{const b=e.target.closest('[data-t]');if(!b)return;type=b.dataset.t;$('muT').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));run()};
  setTimeout(()=>$('muQ')&&$('muQ').focus(),80)}

/* ---- one review ---- */
async function muTracks(x){if(x.type!=='album'||x.tracks)return;try{
  if(x.src==='dz'){const d=await muJsonp('album/'+encodeURIComponent(x.id));x.tracks=((d.tracks&&d.tracks.data)||[]).map((t,i)=>({n:i+1,t:t.title}));if(!x.year&&d.release_date)x.year=+String(d.release_date).slice(0,4)}
  else{const j=await mfetch('https://itunes.apple.com/lookup?country=gb&entity=song&id='+encodeURIComponent(x.id));
    x.tracks=(j.results||[]).filter(r=>r.wrapperType==='track').sort((a,b)=>(a.discNumber-b.discNumber)||(a.trackNumber-b.trackNumber)).map(r=>({n:r.trackNumber,t:r.trackName}))}
  muSave()}catch(e){}}
function muEntry(key){const x=MUREV.items[key];if(!x)return;
  const trk=()=>x.type!=='album'?'':x.tracks?`<div class="mu-sec">Standout tracks</div><ol class="mu-trk">${x.tracks.map((t,i)=>`<li><button type="button" data-tk="${i}" aria-pressed="${(x.top||[]).includes(i)}"><span class="num">${t.n}</span><b>${esc(t.t)}</b><i>♥</i></button></li>`).join('')}</ol>`:'<div class="mu-load">Loading tracklist…</div>';
  openSheet(x.type,`<div class="mu-ent"><div class="mu-hd">${x.img?`<img src="${esc(muArt(x.img,600))}" alt="">`:''}<div><b>${esc(x.title)}</b><span>${esc(x.artist)}</span><small>${[x.album,x.year].filter(Boolean).map(esc).join(' ')}</small></div></div>
    <div class="mu-row">${muRateCtl(x.rating)}<button type="button" class="mu-hrt" id="muFav" aria-pressed="${!!x.fav}" aria-label="favourite">♥</button></div>
    <label class="mu-lab">Listened<input class="inp" type="date" id="muD" value="${esc(x.d||DAYK)}"></label>
    <textarea class="inp mu-rev" id="muRev" rows="4" placeholder="Write a review">${esc(x.review||'')}</textarea>
    <div id="muTrk">${trk()}</div>
    <div class="bigbtns"><button class="btn d" type="button" id="muDel">Delete</button><span style="flex:1"></span><button class="btn p" type="button" id="muOk">Done</button></div></div>`);
  muRateBind(v=>{x.rating=v;muSave()});
  $('muFav').onclick=e=>{x.fav=!x.fav;e.currentTarget.setAttribute('aria-pressed',x.fav);muSave()};
  $('muD').onchange=e=>{x.d=e.target.value||DAYK;muSave()};
  let rt=null;$('muRev').oninput=e=>{x.review=e.target.value;clearTimeout(rt);rt=setTimeout(muSave,600)};
  $('muTrk').onclick=e=>{const b=e.target.closest('[data-tk]');if(!b)return;const i=+b.dataset.tk,s=new Set(x.top||[]);s.has(i)?s.delete(i):s.add(i);x.top=[...s];b.setAttribute('aria-pressed',s.has(i));muSave()};
  $('muOk').onclick=()=>{clearTimeout(rt);x.review=$('muRev').value;closeSheet();muSave()};
  $('muDel').onclick=e=>{const b=e.currentTarget;if(!b.dataset.arm){b.dataset.arm=1;b.textContent='Tap again to delete';return}delete MUREV.items[key];closeSheet();muSave()};
  if(x.type==='album'&&!x.tracks)muTracks(x).then(()=>{const t=$('muTrk');if(t&&MUREV.items[key]===x)t.innerHTML=trk()})}
