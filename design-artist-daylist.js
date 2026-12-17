/* Artist pages. Popularity is local to the listener, not a global chart. */
let fwPrevView='home', fwCurrentView='home';
const _fwShowView=showView;
showView=function(v){
  if(v!==fwCurrentView){
    if(fwCurrentView!=='artist')fwPrevView=fwCurrentView;
    fwCurrentView=v;
  }
  _fwShowView(v);
  if(v==='artist')$('#pageName').textContent='Artist';
};
addEventListener('popstate',event=>{
  if(fwCurrentView!=='artist')return;
  if(event.state?.fwArtist)openArtist(event.state.fwArtist,false);
  else showView(fwPrevView);
});

const artistCredits=credit=>credit.split(/\s+(?:ft\.?|feat\.?|&|x)\s+|,\s+/i).map(s=>s.trim()).filter(Boolean);
const artistPlays=t=>wrapped.tracks[t.id]?.plays||0;
const artistRank=(a,b)=>artistPlays(b)-artistPlays(a)||
  Number(isLiked(b.id))-Number(isLiked(a.id))||
  (wrapped.tracks[b.id]?.secs||0)-(wrapped.tracks[a.id]?.secs||0);

function artistNeighbors(tracks,pool,name){
  const collaborators=new Set(),categories=new Set(),tags=new Set();
  for(const t of tracks){
    artistCredits(t.artist).forEach(c=>collaborators.add(c.toLowerCase()));
    songCats(t).forEach(c=>{if(c!=='uncategorized')categories.add(c)});
    if(t.tag)tags.add(t.tag);
  }
  const artists=new Map();
  for(const t of pool){
    const artist=artistCredits(t.artist)[0];
    if(!artist)continue;
    const key=artist.toLowerCase();
    if(key===name.toLowerCase())continue;
    const score=(collaborators.has(key)?10:0)+(tags.has(t.tag)?3:0)+
      songCats(t).filter(c=>categories.has(c)).length*2;
    if(!score)continue;
    const prev=artists.get(key);
    if(!prev||score>prev.score||(prev.score===score&&t.art?.startsWith('assets/')))
      artists.set(key,{artist,t,score});
  }
  return [...artists.values()].sort((a,b)=>b.score-a.score).slice(0,8);
}

let openArtistName=null;
function openArtist(name,push=true){
  name=artistCredits(String(name||''))[0];
  if(!name||name.toLowerCase()==='your file')return;
  const key=name.toLowerCase();
  const pool=halalOnly(CATALOG);
  const all=pool.filter(t=>artistCredits(t.artist).some(a=>a.toLowerCase()===key)).sort(artistRank);
  if(!all.length){toast('No songs by '+name+' in the library yet');return}
  if(fwCurrentView==='artist'&&openArtistName===name)push=false;
  openArtistName=name;
  const local=all.find(t=>t.art?.startsWith('assets/'));
  const hero=local||all[0];
  const plays=all.reduce((sum,t)=>sum+artistPlays(t),0);
  const isFollowing=followed.some(x=>x.toLowerCase()===key);
  const solo=all.filter(t=>artistCredits(t.artist).length===1);
  const collabs=all.filter(t=>artistCredits(t.artist).length>1);
  const neighbors=artistNeighbors(all,pool,name);
  const detail=$('#artistDetail');
  detail.innerHTML=`
    <div class="artist-hero">
      <img class="artist-hero-bg" alt="" src="${esc(hero.art||'assets/moonlight.webp')}">
      <button class="artist-back" data-artist-back aria-label="Back">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m14.5 5.5-6 6.5 6 6.5"/></svg>
      </button>
      <div class="artist-hero-inner">
        <div class="artist-info">
          <div class="eyebrow">Artist</div>
          <h2>${esc(name)}</h2>
          <p>${all.length} song${all.length===1?'':'s'} on Freewave${plays?' · '+plays+' play'+(plays===1?'':'s')+' by you':''}</p>
        </div>
        <div class="artist-sleeve" aria-hidden="true"><img src="${esc(hero.art||'assets/logo.png')}" alt=""></div>
      </div>
    </div>
    <div class="pl-actions artist-actions">
      <button class="btn btn-lime" id="artistPlay">${playSVG} Play</button>
      <button class="btn btn-ghost" id="artistShuffle">Shuffle</button>
      <button class="btn btn-ghost" id="artistFollow" aria-pressed="${isFollowing}">${isFollowing?'Following':'Follow'}</button>
    </div>
    <section>
      <div class="sec-head"><div><h2>Popular</h2><p>${plays?'Your most played tracks first.':'Catalog picks. Your plays and likes shape this list.'}</p></div></div>
      <div class="rows" id="artistTopRows"></div>
    </section>
    <section>
      <div class="sec-head"><h2>Discography</h2>
        <select aria-label="Sort discography" id="artistSort">
          <option value="rank">Popular</option><option value="title">Title A–Z</option>
        </select>
      </div>
      ${solo.length&&collabs.length?`<div class="chips" id="artistFilters">
        <button data-credit="all">All · ${all.length}</button>
        <button data-credit="solo">Solo · ${solo.length}</button>
        <button data-credit="collabs">Collaborations · ${collabs.length}</button>
      </div>`:''}
      <div class="cards artist-disc" id="artistDiscCards"></div>
    </section>
    ${neighbors.length?`<section>
      <div class="sec-head"><h2>Related artists</h2></div>
      <div class="artist-neighbors">${neighbors.map(({artist,t})=>
        `<button data-artist-link="${esc(artist)}"><img alt="" loading="lazy" src="${esc(t.art||'assets/logo.png')}"><b>${esc(artist)}</b></button>`).join('')}</div>
    </section>
    <section>
      <div class="sec-head"><h2>More like ${esc(name)}</h2></div>
      <div class="rows" id="artistSimilarRows"></div>
    </section>`:''}`;

  // Use the full queue when a top track is clicked, even if the list shows five.
  renderRows($('#artistTopRows'),all.slice(0,5),'artist-top','');
  LISTS['artist-top']=all;
  if(neighbors.length)renderRows($('#artistSimilarRows'),neighbors.map(n=>n.t),'artist-similar','');

  let filter='all';
  function renderDiscography(){
    const tracks={all,solo,collabs}[filter].slice();
    if($('#artistSort').value==='title')tracks.sort((a,b)=>a.title.localeCompare(b.title));
    renderCards($('#artistDiscCards'),tracks,'artist-disc');
    detail.querySelectorAll('[data-credit]').forEach(btn=>{
      btn.setAttribute('aria-pressed',btn.dataset.credit===filter);
    });
  }
  detail.querySelectorAll('[data-credit]').forEach(btn=>{
    btn.onclick=()=>{filter=btn.dataset.credit;renderDiscography()};
  });
  $('#artistSort').onchange=renderDiscography;
  renderDiscography();

  $('#artistPlay').onclick=()=>playList(all,0);
  $('#artistShuffle').onclick=()=>{
    shuffle=true;$('#shuffleBtn').classList.add('on');
    playList(all,Math.floor(Math.random()*all.length));
  };
  $('#artistFollow').onclick=()=>{
    const btn=$('#artistFollow');
    const active=followed.some(x=>x.toLowerCase()===key);
    if(active)followed=followed.filter(x=>x.toLowerCase()!==key);
    else followed.push(name);
    btn.textContent=active?'Follow':'Following';
    btn.setAttribute('aria-pressed',!active);
    store.set('fw_followed',followed);
    renderAlbumsLike();renderMadeForYou();
    toast((active?'Unfollowed ':'Following ')+name);
  };
  if(push)try{history.pushState({fwArtist:name},'')}catch{}
  showView('artist');
}

document.addEventListener('click',e=>{
  if(e.target.closest('[data-artist-back]')){
    if(history.state?.fwArtist)history.back();
    else showView(fwPrevView);
    return;
  }
  const link=e.target.closest('[data-artist-link]');
  if(link){
    e.preventDefault();e.stopPropagation();
    if(!$('#nowPlaying').hidden)closeNowPlaying();
    openArtist(link.dataset.artistLink);
  }
},true);

/*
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
