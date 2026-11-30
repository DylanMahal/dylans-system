/* ================= MEDIA games — PS5 single-player catalog, art + synopsis from Wikipedia ================= */
/* title | year | developer | Wikipedia article (only when the title alone is ambiguous) */
const PS5G=`Astro Bot|2024|Team Asobi
Astro's Playroom|2020|Team Asobi
Marvel's Spider-Man 2|2023|Insomniac Games
Marvel's Spider-Man: Miles Morales|2020|Insomniac Games
Marvel's Spider-Man Remastered|2020|Insomniac Games|Marvel's Spider-Man (2018 video game)
God of War Ragnarök|2022|Santa Monica Studio
God of War|2018|Santa Monica Studio|God of War (2018 video game)
The Last of Us Part I|2022|Naughty Dog
The Last of Us Part II Remastered|2024|Naughty Dog|The Last of Us Part II
Uncharted: Legacy of Thieves Collection|2022|Naughty Dog
Ghost of Tsushima Director's Cut|2021|Sucker Punch Productions|Ghost of Tsushima
Ghost of Yōtei|2025|Sucker Punch Productions
Horizon Forbidden West|2022|Guerrilla Games
Horizon Zero Dawn Remastered|2024|Guerrilla Games|Horizon Zero Dawn
Ratchet & Clank: Rift Apart|2021|Insomniac Games
Returnal|2021|Housemarque
Demon's Souls|2020|Bluepoint Games|Demon's Souls (2020 video game)
Death Stranding Director's Cut|2021|Kojima Productions|Death Stranding
Death Stranding 2: On the Beach|2025|Kojima Productions
Final Fantasy XVI|2023|Square Enix
Final Fantasy VII Remake Intergrade|2021|Square Enix|Final Fantasy VII Remake
Final Fantasy VII Rebirth|2024|Square Enix
Stellar Blade|2024|Shift Up
Rise of the Ronin|2024|Team Ninja
Forspoken|2023|Luminous Productions
Elden Ring|2022|FromSoftware
Sekiro: Shadows Die Twice|2019|FromSoftware
Armored Core VI: Fires of Rubicon|2023|FromSoftware
Black Myth: Wukong|2024|Game Science
Lies of P|2023|Round8 Studio
Resident Evil Village|2021|Capcom
Resident Evil 4|2023|Capcom|Resident Evil 4 (2023 video game)
Resident Evil 2|2019|Capcom|Resident Evil 2 (2019 video game)
Resident Evil 7: Biohazard|2017|Capcom
Dead Space|2023|Motive Studio|Dead Space (2023 video game)
Silent Hill 2|2024|Bloober Team|Silent Hill 2 (2024 video game)
The Callisto Protocol|2022|Striking Distance Studios
Alan Wake 2|2023|Remedy Entertainment
Control Ultimate Edition|2020|Remedy Entertainment|Control (video game)
Cyberpunk 2077|2020|CD Projekt Red
The Witcher 3: Wild Hunt|2015|CD Projekt Red
Red Dead Redemption 2|2018|Rockstar Games
Hogwarts Legacy|2023|Avalanche Software
Star Wars Jedi: Survivor|2023|Respawn Entertainment
Star Wars Jedi: Fallen Order|2019|Respawn Entertainment
Star Wars Outlaws|2024|Massive Entertainment
Assassin's Creed Shadows|2025|Ubisoft Quebec
Assassin's Creed Mirage|2023|Ubisoft Bordeaux
Assassin's Creed Valhalla|2020|Ubisoft Montreal
Prince of Persia: The Lost Crown|2024|Ubisoft Montpellier
Marvel's Guardians of the Galaxy|2021|Eidos-Montréal|Guardians of the Galaxy (video game)
Batman: Arkham Knight|2015|Rocksteady Studios
Indiana Jones and the Great Circle|2024|MachineGames
Wolfenstein II: The New Colossus|2017|MachineGames
Doom: The Dark Ages|2025|id Software
Doom Eternal|2020|id Software
Baldur's Gate 3|2023|Larian Studios
Persona 5 Royal|2019|Atlus
Persona 3 Reload|2024|Atlus
Metaphor: ReFantazio|2024|Atlus
Like a Dragon: Infinite Wealth|2024|Ryu Ga Gotoku Studio
Yakuza 0|2015|Ryu Ga Gotoku Studio
Judgment|2018|Ryu Ga Gotoku Studio|Judgment (video game)
Dragon's Dogma 2|2024|Capcom
Monster Hunter Wilds|2025|Capcom
Devil May Cry 5|2019|Capcom
Clair Obscur: Expedition 33|2025|Sandfall Interactive
Kingdom Come: Deliverance II|2025|Warhorse Studios
Metal Gear Solid Delta: Snake Eater|2025|Konami
Metal Gear Solid V: The Phantom Pain|2015|Kojima Productions
Hades|2020|Supergiant Games|Hades (video game)
Hollow Knight|2017|Team Cherry
Dead Cells|2018|Motion Twin
Celeste|2018|Maddy Makes Games|Celeste (video game)
Sifu|2022|Sloclap
Stray|2022|BlueTwelve Studio|Stray (video game)
Kena: Bridge of Spirits|2021|Ember Lab
Tales of Arise|2021|Bandai Namco
Ys X: Nordics|2023|Nihon Falcom
NieR: Automata|2017|PlatinumGames
NieR Replicant ver.1.22474487139...|2021|Toylogic|Nier Replicant ver.1.22474487139...
Ori and the Will of the Wisps|2020|Moon Studios
Inside|2016|Playdead|Inside (video game)
Little Nightmares II|2021|Tarsier Studios
Outer Wilds|2019|Mobius Digital
Disco Elysium: The Final Cut|2021|ZA/UM|Disco Elysium
Detroit: Become Human|2018|Quantic Dream
Days Gone|2019|Bend Studio
Until Dawn|2024|Ballistic Moon|Until Dawn
Firewatch|2016|Campo Santo|Firewatch
It Takes Two|2021|Hazelight Studios
Split Fiction|2025|Hazelight Studios
Tetris Effect: Connected|2020|Monstars|Tetris Effect
Gran Turismo 7|2022|Polyphony Digital
Hitman World of Assassination|2023|IO Interactive|Hitman 3
Mafia: The Old Country|2025|Hangar 13
A Plague Tale: Requiem|2022|Asobo Studio
Hellblade II|2024|Ninja Theory|Senua's Saga: Hellblade II
Hellblade: Senua's Sacrifice|2017|Ninja Theory
Dredge|2023|Black Salt Games|Dredge (video game)
Tunic|2022|Isometricorp Games|Tunic (video game)
Pacific Drive|2024|Ironwood Studios
Lords of the Fallen|2023|Hexworks|Lords of the Fallen (2023 video game)
Wo Long: Fallen Dynasty|2023|Team Ninja
Nioh 2|2020|Team Ninja
Bloodborne|2015|FromSoftware`.split('\n').map(l=>{const [t,y,d,w]=l.split('|');return {t,y:+y,d,w:w||t}});

const WIKI='https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&';
/* box art for a batch of article titles, keyed by the title we asked for */
async function gCovers(names){const out={};if(!names.length)return out;
  try{const j=await mfetch(WIKI+'action=query&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=any&titles='+encodeURIComponent(names.join('|')),{},6000);
    const q=j.query||{},alias={};(q.normalized||[]).concat(q.redirects||[]).forEach(r=>{alias[r.to]=alias[r.from]||r.from});
    (q.pages||[]).forEach(p=>{if(!p.thumbnail)return;let n=p.title;const seen=[n];while(alias[n]){n=alias[n];seen.push(n)}seen.forEach(s=>out[s]=p.thumbnail.source)})}catch(e){}
  return out}
const gItem=(g,img)=>({key:'ps5'+norm(g.w).replace(/[^a-z0-9]+/g,'-'),src:'wiki',id:g.w,title:g.t,img:img||'',year:g.y,kind:'PS5',by:g.d,genres:[],url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(g.w.replace(/ /g,'_'))});
MSRC.ps5=async(k,q)=>{const n=norm(q);
  const hits=PS5G.map(g=>({g,s:Math.max(mSim(g.t,q),norm(g.t).includes(n)?.9:0)})).filter(o=>o.s>=.4).sort((a,b)=>b.s-a.s).slice(0,15).map(o=>o.g);
  const art=await gCovers(hits.map(g=>g.w));return hits.map(g=>gItem(g,art[g.w]))};
/* anything not in the list: search Wikipedia, keep only video-game articles */
MSRC.wikigame=async(k,q)=>{const j=await mfetch(WIKI+'action=query&generator=search&gsrlimit=12&gsrsearch='+encodeURIComponent(q+' video game')+'&prop=pageimages|extracts&piprop=thumbnail&pithumbsize=500&pilicense=any&exintro=1&explaintext=1&exsentences=2&exlimit=12');
  /* a game article's first sentence says what it is: "X is a 2013 action-adventure game" (GTA V never says "video game").
     films, characters and series that merely mention a game are left out. a number in the query ("gta 5") puts the
     matching numbered title (Grand Theft Auto V) first */
  const ISGAME=/^[^.]*?\b(is|was|are)\s+(a|an|the)\b(?:(?!\b(film|television|series|novel|character|protagonist|album|song|book|manga|anime)\b)[^.]){0,90}\bgame\b/i;
  const num=+((q.match(/\b(\d{1,2})\b/)||[])[1]||0),ROM=['','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX'];
  const re=num?new RegExp('\\b('+(ROM[num]||num)+'|'+num+')\\b'):null,hit=p=>re&&re.test(p.title.replace(/\s*\(.*\)$/,''))?0:1;
  return ((j.query&&j.query.pages)||[]).filter(p=>ISGAME.test(p.extract||'')&&!/^(List of|Development of)/.test(p.title)).sort((a,b)=>hit(a)-hit(b)||a.index-b.index)
    .map(p=>({...gItem({t:p.title.replace(/ \((\d{4} )?video game\)$/,''),w:p.title,y:+((p.extract||'').match(/\b(19[89]\d|20[0-3]\d)\b/)||[])[1]||null,d:''},p.thumbnail&&p.thumbnail.source),kind:'game',syn:p.extract}))};
/* full synopsis + full-size art once a game is picked */
async function menrichGame(k,it){if(it.src!=='wiki')return;try{const m=await mfetch('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(it.id.replace(/ /g,'_')));
  const c=MEDIA[k].items[it.key];if(!c)return;Object.assign(c,{syn:m.extract||c.syn,img:c.img||(m.originalimage&&m.originalimage.source)||(m.thumbnail&&m.thumbnail.source)||''});saveMedia(k);return c.title}catch(e){}}
