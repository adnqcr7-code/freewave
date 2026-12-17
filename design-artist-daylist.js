/* ============================================================
   FREEWAVE studio round 2 — ARTIST PAGES + DAYLIST
   Concept build (copy only, not live).
   Hooks into existing globals: CATALOG, LISTS, liked, followed,
   wrapped, playlists, playList, renderRows, renderCards,
   similarSongs, genreTracks, seededShuffle, artistKey, esc, $.
   Merge: include this file after app.js, add the two HTML
   blocks (daylist section + artist pane), append the CSS block,
   and the 4 small app.js edits listed in MERGE-NOTES.md.
   ============================================================ */

/* ---------- view history: back button that actually goes back ---------- */
let fwPrevView='home', fwCurrentView='home';
const _fwShowView=showView;
showView=function(v){
  if(v!==fwCurrentView){ if(fwCurrentView!=='artist')fwPrevView=fwCurrentView; fwCurrentView=v; }
  _fwShowView(v);
};
addEventListener('popstate',()=>{
  if(fwCurrentView==='artist')showView(fwPrevView||'home');
});

/* ============================================================
   ARTIST PAGE
   ============================================================ */
function artistTracks(name){
  const key=name.toLowerCase();
  const primary=[], featured=[];
  halalOnly(CATALOG).forEach((t,i)=>{
    if(artistKey(t.artist).toLowerCase()===key)primary.push({t,i});
    else if(t.artist.toLowerCase().includes(key))featured.push({t,i});
  });
  // rank: your plays first, then liked, then catalog order (biggest songs sit early)
  const rank=o=>{
    const w=(wrapped.tracks||{})[o.t.id];
    return (w?Math.min(w.plays,20)*100+Math.min(w.secs,600):0)
      +(isLiked(o.t.id)?500:0)-o.i;
  };
  primary.sort((a,b)=>rank(b)-rank(a));
  featured.sort((a,b)=>rank(b)-rank(a));
  return {primary:primary.map(o=>o.t),featured:featured.map(o=>o.t)};
}
function artistPlays(name){
  const key=name.toLowerCase(); let plays=0,secs=0;
  Object.entries(wrapped.artists||{}).forEach(([a,v])=>{
    if(artistKey(a).toLowerCase()===key){plays+=v.plays||0;secs+=v.secs||0}
  });
  return {plays,secs};
}
let openArtistName=null;
function openArtist(name,push=true){
  name=artistKey(String(name||'').trim());
  if(!name||name.toLowerCase()==='your file')return;
  const {primary,featured}=artistTracks(name);
  const all=[...primary,...featured];
  if(!all.length){toast('No songs by '+name+' in the library yet');return}
  openArtistName=name;
  const hero=primary.find(t=>t.art&&t.art.startsWith('assets/'))||primary[0]||all[0];
  const art=hero&&hero.art;
  const likedCount=all.filter(t=>isLiked(t.id)).length;
  const mine=artistPlays(name);
  const isFollowing=followed.some(x=>x.toLowerCase()===name.toLowerCase());
  const top=primary.slice(0,5);
  const similar=similarSongs(primary[0]||all[0],new Set(all.map(t=>t.id))).slice(0,8);
  // fans-also-like chips: main artists of the similar pool
  const alsoLike=[...new Set(similar.map(t=>artistKey(t.artist)))]
    .filter(a=>a.toLowerCase()!==name.toLowerCase()).slice(0,6);

  $('#artistDetail').innerHTML=`
    <div class="artist-hero">
      ${art?`<div class="artist-hero-bg" style="background-image:url('${esc(art)}')"></div>`:''}
      <button class="artist-back" data-artist-back aria-label="Back">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5-6 6.5 6 6.5"/></svg>
      </button>
      <div class="artist-hero-inner">
        ${art?`<img class="artist-hero-pfp" src="${esc(art)}" alt="">`
             :`<span class="artist-hero-pfp noart">${noteSVG}</span>`}
        <div style="min-width:0">
          <div class="eyebrow">Artist</div>
          <h2>${esc(name)}</h2>
          <p>${all.length} song${all.length===1?'':'s'} on FREEWAVE
             ${likedCount?' · '+likedCount+' in your Liked Songs':''}
             ${mine.plays?' · you played them '+mine.plays+' time'+(mine.plays===1?'':'s'):''}</p>
        </div>
      </div>
    </div>
    <div class="pl-actions artist-actions">
      <button class="btn btn-lime" id="artistPlay">${playSVG} Play</button>
      <button class="btn btn-ghost" id="artistShuffle">Shuffle</button>
      <button class="btn ${isFollowing?'btn-lime':'btn-ghost'}" id="artistFollow">${isFollowing?'Following':'Follow'}</button>
    </div>
    <section>
      <div class="sec-head"><div><h2>Top songs</h2><p>Ranked by your plays, your likes, then the big ones.</p></div></div>
      <div class="rows" id="artistTopRows"></div>
    </section>
    ${similar.length?`<section>
      <div class="sec-head"><div><h2>More like ${esc(name)}</h2><p>Same energy, different artists.</p></div></div>
      ${alsoLike.length?`<div class="chips" style="margin-bottom:14px">${alsoLike.map(a=>
        `<button data-artist-link="${esc(a)}">${esc(a)}</button>`).join('')}</div>`:''}
      <div class="rows" id="artistSimilarRows"></div>
    </section>`:''}
    <section>
      <div class="sec-head"><div><h2>Discography</h2><p>Everything by ${esc(name)} in the library${featured.length?', features included':''}.</p></div></div>
      <div class="cards artist-disc" id="artistDiscCards"></div>
    </section>`;

  renderRows($('#artistTopRows'),top,'artist-top','');
  if(similar.length)renderRows($('#artistSimilarRows'),similar,'artist-similar','');
  renderCards($('#artistDiscCards'),all,'artist-disc');

  $('#artistPlay').onclick=()=>{playList(all,0);toast('Playing '+name)};
  $('#artistShuffle').onclick=()=>{
    shuffle=true;$('#shuffleBtn').classList.add('on');
    playList(all,Math.floor(Math.random()*all.length));toast('Shuffling '+name);
  };
  $('#artistFollow').onclick=()=>{
    const btn=$('#artistFollow');
    if(followed.some(x=>x.toLowerCase()===name.toLowerCase())){
      followed=followed.filter(x=>x.toLowerCase()!==name.toLowerCase());
      btn.textContent='Follow';btn.className='btn btn-ghost';
      toast('Unfollowed '+name);
    }else{
      followed.push(name);
      btn.textContent='Following';btn.className='btn btn-lime';
      toast('Following '+name+' — they are in Made for you now');
    }
    store.set('fw_followed',followed);
    renderAlbumsLike(); renderMadeForYou();
  };
  if(push)try{history.pushState({fwArtist:name},'')}catch{}
  showView('artist');
}

/* tap artist name/card anywhere */
document.addEventListener('click',e=>{
  const back=e.target.closest('[data-artist-back]');
  if(back){showView(fwPrevView||'home');return}
  const link=e.target.closest('[data-artist-link]');
  if(link){
    e.preventDefault(); e.stopPropagation();
    // from Now Playing: close it first so the page is visible
    if(!$('#nowPlaying').hidden)closeNowPlaying();
    openArtist(link.dataset.artistLink);
  }
},true); // capture: beat the row/card play handlers

/* ============================================================
   DAYLIST — changes with the time of day
   ============================================================ */
const DAYPARTS=[
  {id:'morning',label:'Morning',from:5,to:11,next:'11 AM',
   cats:['pop','chill','party'],bg:'linear-gradient(140deg,#854d0e,#2a1a05)',
   names:['morning clean rotation','sunrise pop main character','coffee first, feelings later',
          'wake up, it is a good song','breakfast bangers no crumbs']},
  {id:'afternoon',label:'Afternoon',from:11,to:17,next:'5 PM',
   cats:['hiphop','pop','workout','party'],bg:'linear-gradient(140deg,#365314,#141f05)',
   names:['afternoon heat check','school is over, volume up','midday main character walk',
          'lunch break loud','homework? never met her']},
  {id:'evening',label:'Evening',from:17,to:22,next:'10 PM',
   cats:['rnb','pop','hiphop','sad'],bg:'linear-gradient(140deg,#701a3a,#26081a)',
   names:['evening in your feelings','golden hour r&b','dinner with the weeknd',
          'sunset drive, windows down','pre-night feelings loading']},
  {id:'late',label:'Late night',from:22,to:5,next:'5 AM',
   cats:['latenight','sad','rnb','electronic'],bg:'linear-gradient(140deg,#1e1b4b,#0a0620)',
   names:['late night phonk drive','3am thoughts, no sleep','moonlight over everything',
          'night owl rotation','sad songs at full volume']},
];
function daypartNow(){
  const forced=new URLSearchParams(location.search).get('daylist');
  if(forced){const f=DAYPARTS.find(p=>p.id===forced);if(f)return f}
  const h=new Date().getHours();
  return DAYPARTS.find(p=>p.from<p.to?(h>=p.from&&h<p.to):(h>=p.from||h<p.to))||DAYPARTS[3];
}
function daylistData(part){
  const day=Math.floor(Date.now()/86400000);
  const seed=day*97+part.id.length*131+part.from;
  const name=part.names[seed%part.names.length];
  const pool=halalOnly(CATALOG).filter(t=>part.cats.some(c=>songCats(t).includes(c)));
  const likedPool=pool.filter(t=>isLiked(t.id));
  const rest=pool.filter(t=>!isLiked(t.id));
  // your liked songs in this mood lead, category pool fills the rest
  const tracks=[...seededShuffle(likedPool,seed),...seededShuffle(rest,seed+7)]
    .filter((t,i,a)=>a.findIndex(x=>x.id===t.id)===i).slice(0,25);
  return {part,name,tracks};
}
let currentDaylist=null;
function renderDaylist(){
  const card=$('#daylistCard'); if(!card)return;
  const {part,name,tracks}=daylistData(daypartNow());
  currentDaylist={part,name,tracks};
  const localArt=t=>t.art&&t.art.startsWith('assets/');
  let thumbs=tracks.filter(localArt).slice(0,4);
  if(thumbs.length<4){ // top up collage with local-art songs from the same mood
    const extra=halalOnly(CATALOG).filter(t=>localArt(t)&&part.cats.some(c=>songCats(t).includes(c))
      &&!thumbs.some(x=>x.id===t.id));
    thumbs=[...thumbs,...seededShuffle(extra,part.from*13+name.length)].slice(0,4);
  }
  while(thumbs.length<4&&tracks[thumbs.length])thumbs.push(tracks[thumbs.length]);
  const preview=tracks.slice(0,3).map(t=>esc(t.title)).join(' · ');
  card.innerHTML=`
    <div class="daylist" style="background:${part.bg}">
      <div class="daylist-main">
        <div class="daylist-kicker">Your daylist · ${esc(part.label)}</div>
        <b class="daylist-name">${esc(name)}</b>
        <span class="daylist-desc">Made for right now from your likes + ${esc(part.label.toLowerCase())} energy.
          Fresh one at ${esc(part.next)}.</span>
        <span class="daylist-preview">${preview}</span>
        <div class="row-btns">
          <button data-daylist-play>${playSVG} Play</button>
          <button class="ghost" data-daylist-save>Save</button>
        </div>
      </div>
      <div class="daylist-collage">${thumbs.map(t=>`<img src="${esc(t.art)}" alt="" loading="lazy">`).join('')}</div>
    </div>`;
}
document.addEventListener('click',e=>{
  if(e.target.closest('[data-daylist-play]')&&currentDaylist){
    playList(currentDaylist.tracks,0);
    toast('Playing your daylist: '+currentDaylist.name); return;
  }
  if(e.target.closest('[data-daylist-save]')&&currentDaylist){
    playlists.unshift({name:currentDaylist.name,tracks:currentDaylist.tracks});
    store.set('fw_playlists',playlists); refreshAll();
    toast('Saved "'+currentDaylist.name+'" to your playlists');
  }
});
/* refresh when the part of day flips */
let lastDaypartId=daypartNow().id;
setInterval(()=>{
  const id=daypartNow().id;
  if(id!==lastDaypartId){lastDaypartId=id;renderDaylist()}
},60000);
/* keep it fresh whenever the app re-renders (likes change the mix) */
const _fwRefreshAll=refreshAll;
refreshAll=function(){_fwRefreshAll();renderDaylist()};

renderDaylist();
/* QA / deep link: ?artist=The%20Weeknd */
const _qaArtist=new URLSearchParams(location.search).get('artist');
if(_qaArtist)setTimeout(()=>openArtist(_qaArtist,false),400);
