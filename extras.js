/* customize studio UI + publish (split from app.js for deploy size) */
function czChips(sel,attr,val){$$(sel+' .chip').forEach(b=>b.classList.toggle('on',b.dataset[attr]===val))}
function renderCustomize(){
  appearance.render();
  $('#riceRow').innerHTML=RICE_PRESETS.map(([id,name,sub])=>{
    const active=Object.entries(RICE_PRESETS.find(r=>r[0]===id)[3]).every(([k,v])=>prefs[k]===v);
    return `<button class="rice-card ${active?'on':''}" data-rice="${id}"><b>${name}</b><small>${sub}</small></button>`}).join('');
  $$('#themeRow .theme-card').forEach(b=>b.classList.toggle('on',b.dataset.themeChoice===(prefs.theme||'dark')));
  $('#accentChips').innerHTML=ACCENTS.map(([n,c])=>
    `<button class="accent-dot ${prefs.accent===c?'on':''}" data-accent="${c}" title="${n}" style="background:${c}" aria-label="${n}"></button>`).join('');
  const custom=$('#accentCustom'),hex=$('#accentHex');
  if(/^#[0-9a-f]{6}$/i.test(prefs.accent)){custom.value=prefs.accent; if(document.activeElement!==hex)hex.value=prefs.accent}
  czChips('#fontChips','font',prefs.font);
  czChips('#fontScopeChips','fontScope',prefs.fontScope);
  $('#radiusRange').value=prefs.radius; $('#radiusVal').textContent=prefs.radius+'px';
  czChips('#densityChips','density',prefs.density);
  czChips('#playerStyleChips','playerStyle',prefs.playerStyle);
  czChips('#npStyleChips','npStyle',prefs.npStyle);
  czChips('#animChips','anim',prefs.anim);
  $('#sectionToggles').innerHTML=czSectionOrder().map(id=>{
    const name=HOME_SECTIONS.find(([i])=>i===id)[1];
    return `<div class="toggle-row cz-sec-row"><span>${name}</span>
    <span class="cz-sec-btns"><button class="cz-move" data-sec-move="${id}:-1" aria-label="Move ${name} up">↑</button><button class="cz-move" data-sec-move="${id}:1" aria-label="Move ${name} down">↓</button>
    <button class="${prefs.hidden.includes(id)?'':'on'}" data-section-toggle="${id}" aria-label="Toggle ${name}"></button></span></div>`}).join('');
  const it=$('#islamicToggle'); if(it)it.classList.toggle('on',!!prefs.islamic);
  $$('#islamicModeChips .chip').forEach(b=>b.classList.toggle('on',b.dataset.islamicMode===(prefs.islamicMode||'warn')));
}
function czSet(key,val){prefs[key]=val;applyPrefs(true);renderCustomize()}
document.addEventListener('click',e=>{
  const rice=e.target.closest('[data-rice]');
  if(rice){const preset=RICE_PRESETS.find(r=>r[0]===rice.dataset.rice);
    if(preset){Object.assign(prefs,preset[3]);applyPrefs(true);renderCustomize();toast(preset[1]+' applied')}return}
  const tc=e.target.closest('[data-theme-choice]');
  if(tc){czSet('theme',tc.dataset.themeChoice);return}
  const ac=e.target.closest('[data-accent]');
  if(ac){czSet('accent',ac.dataset.accent);return}
  const fc=e.target.closest('[data-font]');
  if(fc){czSet('font',fc.dataset.font);return}
  const fs=e.target.closest('[data-font-scope]');
  if(fs){czSet('fontScope',fs.dataset.fontScope);return}
  const ps=e.target.closest('[data-player-style]');
  if(ps){czSet('playerStyle',ps.dataset.playerStyle);return}
  const ns=e.target.closest('[data-np-style]');
  if(ns){czSet('npStyle',ns.dataset.npStyle);return}
  const an=e.target.closest('[data-anim]');
  if(an){czSet('anim',an.dataset.anim);return}
  const mv=e.target.closest('[data-sec-move]');
  if(mv){const [id,dir]=mv.dataset.secMove.split(':');const order=czSectionOrder();
    const i=order.indexOf(id),j=i+ +dir;
    if(j>=0&&j<order.length){[order[i],order[j]]=[order[j],order[i]];prefs.sectionOrder=order;applyPrefs(true);renderCustomize()}return}
  const tg=e.target.closest('[data-section-toggle]');
  if(tg){const id=tg.dataset.sectionToggle;
    prefs.hidden=prefs.hidden.includes(id)?prefs.hidden.filter(x=>x!==id):[...prefs.hidden,id];
    applyPrefs(true);renderCustomize();return}
  const im=e.target.closest('[data-islamic-mode]');
  if(im){prefs.islamicMode=im.dataset.islamicMode;applyPrefs(true);renderCustomize();refreshAll();renderShelves();return}
  const dn=e.target.closest('[data-density]');
  if(dn){czSet('density',dn.dataset.density);return}
});
document.addEventListener('input',e=>{
  if(e.target.id==='accentCustom'){prefs.accent=e.target.value;applyPrefs(true);
    $('#accentHex').value=e.target.value;
    $$('#accentChips .accent-dot').forEach(d=>d.classList.toggle('on',d.dataset.accent===prefs.accent));return}
  if(e.target.id==='accentHex'){const v=e.target.value.trim();
    if(/^#[0-9a-f]{6}$/i.test(v)){prefs.accent=v.toLowerCase();applyPrefs(true);$('#accentCustom').value=prefs.accent}return}
  if(e.target.id==='radiusRange'){prefs.radius=+e.target.value;applyPrefs(true);
    $('#radiusVal').textContent=prefs.radius+'px';return}
});
const _czReset=document.getElementById('czReset');
if(_czReset)_czReset.onclick=()=>{const keep={islamic:prefs.islamic,islamicMode:prefs.islamicMode};
  prefs=Object.assign({},CZ_DEFAULTS,keep,{hidden:[],sectionOrder:CZ_DEFAULTS.sectionOrder.slice()});
  applyPrefs(true);renderCustomize();toast('Default appearance restored')};
const _it=$('#islamicToggle');
if(_it)_it.onclick=async()=>{
  prefs.islamic=!prefs.islamic;
  if(prefs.islamic)await loadIslamic();
  applyPrefs(true); renderCustomize(); refreshAll(); renderShelves(); renderNasheed();
  toast(prefs.islamic?'Islamic mode on — haram-lyric songs are blocked, nasheed picks on Home':'Islamic mode off');
};
function renderShelves(){
  if(typeof GENRES==='undefined')return;
  GENRES.forEach(([g])=>{const el=$('#shelf-'+g);if(el)renderCards(el,genreTracks(g).slice(0,18),'genre-'+g)});
}
function renderNasheed(){
  const sec=$('#nasheedSection'); if(!sec)return;
  sec.hidden=!prefs.islamic;
  if(prefs.islamic){
    const picks=CATALOG.filter(t=>t.tag==='nasheed'||/maher zain|sami yusuf|zain bhikha|mesut kurtis/i.test(t.artist));
    renderRows($('#nasheedRows'),picks,'nasheed','<div class="empty"><b>No nasheeds yet</b></div>');
  }
}
$('#customizeBtn').onclick=()=>{renderCustomize();$('#customizePanel').classList.toggle('show')};

/* ---------- publish + smart suggestions (scored on this phone only) ---------- */
async function publishPlaylist(pl){
  if(!confirm('Publish "'+pl.name+'" anonymously? Anyone can see and play it. Your name and listening data are NOT attached.'))return;
  toast('Publishing…');
  try{
    const r=await fetch('api/published',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({name:pl.name,tracks:pl.tracks.map(t=>({id:t.id,title:t.title,artist:t.artist,yt:t.yt,art:t.art}))})});
    const j=await r.json();
    if(!j.ok)throw new Error(j.error||'failed');
    toast('Published anonymously — code '+j.code);
    renderPublished();
  }catch(e){toast('Publish failed: '+e.message)}
}
function suggestionScore(pl){
  const likedIds=new Set(liked.map(t=>t.id));
  const artists=new Set(myArtists().map(a=>a.toLowerCase()));
  const recent=new Set(Object.keys(wrapped.tracks||{}));
  let score=0;
  pl.tracks.forEach(t=>{
    if(likedIds.has(t.id))score+=3;
    if(artists.has(artistKey(t.artist).toLowerCase()))score+=2;
    if(recent.has(t.id))score+=1;
  });
  return score;
}
let publishedCache=[];
async function renderPublished(){
  const grid=$('#publishedGrid'); if(!grid)return;
  try{
    const r=await fetch('api/published');
    const j=await r.json();
    publishedCache=(j.playlists||[]).map(p=>({...p,score:suggestionScore(p)}))
      .sort((a,b)=>b.score-a.score);
  }catch{publishedCache=[]}
  if(!publishedCache.length){
    grid.innerHTML='<p style="color:var(--muted);font-size:14px">No published playlists yet. Open one of yours and tap Publish — anonymously.</p>';
    return;
  }
  grid.innerHTML=publishedCache.map((p,i)=>{
    const art=p.tracks.find(t=>t.art)?.art;
    return `<div class="ready" style="background:linear-gradient(140deg,#26262e,#121216);${art?`background-image:linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.75)),url('${esc(art)}');background-size:cover;background-position:center`:''}">
      <b>${esc(p.name)}</b><span>Anonymous${p.score>2?' · picked for you':''}</span>
      <div class="row-btns">
        <button data-pub-play="${i}">Play</button>
        <button class="ghost" data-pub-together="${i}">Together</button>
        <button class="ghost" data-pub-save="${i}">Save</button>
      </div></div>`;
  }).join('');
}
function publishedTracks(p){
  return p.tracks.map(t=>CATALOG.find(c=>c.id===t.id)||
    (t.yt?{id:t.id||('yt'+t.yt),title:t.title,artist:t.artist,yt:t.yt,art:t.art||'',full:true,album:'Published'}:null)).filter(Boolean);
}
document.addEventListener('click',e=>{
  const pp=e.target.closest('[data-pub-play]');
  if(pp){const p=publishedCache[+pp.dataset.pubPlay];playList(publishedTracks(p),0);toast('Playing "'+p.name+'"');return}
  const pt=e.target.closest('[data-pub-together]');
  if(pt){const p=publishedCache[+pt.dataset.pubTogether];startTogether(p.name,publishedTracks(p));return}
  const ps=e.target.closest('[data-pub-save]');
  if(ps){const p=publishedCache[+ps.dataset.pubSave];
    playlists.unshift({name:p.name,tracks:publishedTracks(p)});
    store.set('fw_playlists',playlists);refreshAll();toast('Saved "'+p.name+'"');return}
});


/* ---------- follow artists + made for you (liked/followed only) ---------- */
let followed=store.get('fw_followed',[]);
function artistKey(a){return a.split(/ ft\.? | & |, /)[0].trim()}
function myArtists(){
  const set=new Map();
  followed.forEach(a=>set.set(a.toLowerCase(),a));
  liked.forEach(t=>{const a=artistKey(t.artist);set.set(a.toLowerCase(),a)});
  return [...set.values()];
}
function renderMadeForYou(){
  const chips=$('#moodChips'); if(!chips)return;
  const artists=myArtists();
  if(!artists.length){
    chips.innerHTML='<span style="color:var(--muted);font-size:14px">Like a song or follow an artist below and this fills with only their music.</span>';
    renderCards($('#forYouCards'),[],'foryou');
    return;
  }
  chips.innerHTML=['<button class="on" data-my-artist="">All yours</button>',
    ...artists.slice(0,10).map(a=>{const tr=CATALOG.find(t=>t.artist.toLowerCase().includes(a.toLowerCase()));return `<button data-my-artist="${esc(a)}">${tr&&tr.art?`<img class="chip-pfp" src="${esc(tr.art)}" alt="">`:''}${esc(a)}</button>`})].join('');
  const pool=CATALOG.filter(t=>artists.some(a=>t.artist.toLowerCase().includes(a.toLowerCase())));
  renderCards($('#forYouCards'),seededShuffle(pool,Math.floor(Date.now()/86400000)).slice(0,15),'foryou');
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-my-artist]');
  if(b){
    $$('#moodChips button').forEach(x=>x.classList.toggle('on',x===b));
    const a=b.dataset.myArtist;
    const pool=a?CATALOG.filter(t=>t.artist.toLowerCase().includes(a.toLowerCase()))
      :CATALOG.filter(t=>myArtists().some(x=>t.artist.toLowerCase().includes(x.toLowerCase())));
    renderCards($('#forYouCards'),pool.slice(0,15),'foryou');
    return;
  }
  const fb=e.target.closest('[data-follow]');
  if(fb){
    e.stopPropagation();
    const a=fb.dataset.follow;
    if(followed.some(x=>x.toLowerCase()===a.toLowerCase())){
      followed=followed.filter(x=>x.toLowerCase()!==a.toLowerCase());
      toast('Unfollowed '+a);
    }else{followed.push(a);toast('Following '+a+' — they are in Made for you now')}
    store.set('fw_followed',followed);
    renderAlbumsLike(); renderMadeForYou();
    return;
  }
});
const _renderAlbumsLike=renderAlbumsLike;
renderAlbumsLike=function(){
  _renderAlbumsLike();
  document.querySelectorAll('#albumsLikeShelf .card').forEach((card,i)=>{
    const c=$('#albumsLikeShelf')._cards[i]; if(!c)return;
    const on=followed.some(x=>x.toLowerCase()===c.artist.toLowerCase());
    const btn=document.createElement('span');
    btn.className='follow-btn'+(on?' on':'');
    btn.dataset.follow=c.artist;
    btn.textContent=on?'Following':'Follow';
    card.appendChild(btn);
  });
};

/* ---------- listen together (private: link carries the schedule, no server) ---------- */
function startTogether(name,tracks){
  const clean=tracks.filter(t=>t.yt);
  if(!clean.length){toast('Listen together needs library songs');return}
  const startAt=Date.now()+15000;
  const payload={name,startAt,tracks:clean.map(t=>t.id)};
  const link=location.origin+location.pathname+'#together='+btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  const begin=()=>{toast('Together starts in 15 seconds — send the link now');
    setTimeout(()=>playList(clean,0),Math.max(0,startAt-Date.now()))};
  if(navigator.share){navigator.share({title:'Listen together on FREEWAVE',text:'Join "'+name+'" — we hear the same song at the same time',url:link}).then(begin).catch(()=>{})}
  else{navigator.clipboard.writeText(link).then(()=>{toast('Together link copied');begin()}).catch(()=>prompt('Copy your together link:',link))}
}
function importTogether(){
  if(!location.hash.startsWith('#together='))return;
  try{
    const p=JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(10)))));
    const tracks=p.tracks.map(id=>CATALOG.find(t=>t.id===id)).filter(Boolean);
    if(!tracks.length)return;
    history.replaceState(null,'',location.pathname);
    const wait=p.startAt-Date.now();
    if(wait>0){toast('Together: "'+p.name+'" starts in '+Math.ceil(wait/1000)+'s — get your AirPods ready');
      setTimeout(()=>playList(tracks,0),wait)}
    else{playList(tracks,0);toast('Joined "'+p.name+'" together')}
  }catch{}
}

/* ---------- add songs from the site library to a playlist ---------- */
let addSongsPlaylist=-1, addSongsGenre='all';
function openAddSongs(i){
  addSongsPlaylist=i; addSongsGenre='all';
  $('#addSongsSearch').value='';
  renderAddSongs();
  $('#queuePanel').classList.remove('show');
  $('#lyricsPanel').classList.remove('show');
  $('#addSongsPanel').classList.add('show');
  setTimeout(()=>$('#addSongsSearch').focus(),80);
}
function renderAddSongs(){
  const pl=playlists[addSongsPlaylist]; if(!pl)return;
  $('#addSongsTitle').textContent='Add to "'+pl.name+'"';
  $('#addSongsSub').textContent='Tap + to add, tap ✓ to remove';
  const chips=[['all','All'],...GENRES.map(([g,n])=>[g,n])];
  $('#addSongsChips').innerHTML=chips.map(([g,n])=>
    `<button class="chip ${addSongsGenre===g?'on':''}" data-add-genre="${g}">${esc(n)}</button>`).join('');
  const q=$('#addSongsSearch').value.trim().toLowerCase();
  let list=addSongsGenre==='all'?CATALOG:genreTracks(addSongsGenre);
  if(q)list=list.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(q));
  const inPl=new Set(pl.tracks.map(t=>t.id));
  $('#addSongsList').innerHTML=list.slice(0,80).map(t=>`
    <div class="add-row">
      ${t.art?`<img src="${esc(t.art)}" alt="" loading="lazy">`:`<span class="noart">${noteSVG}</span>`}
      <span style="min-width:0"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></span>
      <button class="add-btn ${inPl.has(t.id)?'in':''}" data-add-song="${esc(t.id)}"
        aria-label="${inPl.has(t.id)?'Remove':'Add'} ${esc(t.title)}">${inPl.has(t.id)?'✓':'+'}</button>
    </div>`).join('')
    ||'<p style="color:var(--muted);font-size:14px;padding:14px 4px">No songs match that search.</p>';
}
$('#addSongsSearch').addEventListener('input',renderAddSongs);
document.addEventListener('click',e=>{
  const chip=e.target.closest('[data-add-genre]');
  if(chip){addSongsGenre=chip.dataset.addGenre;renderAddSongs();return}
  const btn=e.target.closest('[data-add-song]');
  if(btn){
    const pl=playlists[addSongsPlaylist]; if(!pl)return;
    const track=CATALOG.find(t=>t.id===btn.dataset.addSong); if(!track)return;
    const at=pl.tracks.findIndex(t=>t.id===track.id);
    if(at>=0){pl.tracks.splice(at,1);toast('Removed "'+track.title+'"')}
    else{pl.tracks.push(track);toast('Added "'+track.title+'" to '+pl.name)}
    store.set('fw_playlists',playlists);
    refreshAll(); renderAddSongs();
    if(openPlaylistIndex===addSongsPlaylist&&!$('#addSongsPanel').classList.contains('show'))openPlaylist(addSongsPlaylist);
    return;
  }
  if(e.target.closest('[data-close-panel]')&&openPlaylistIndex>=0&&playlists[openPlaylistIndex]
     &&!document.querySelector('[data-pane="playlist"]').hidden){
    openPlaylist(openPlaylistIndex);
  }
});



refreshAll();
