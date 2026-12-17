/* FREEWAVE Round 2: Stats page + Search by lyric
   Loads after app.js. Uses existing globals: wrapped, CATALOG, LISTS, esc,
   rankRows, topEntries, minsOf, streakDays, noteSVG, renderWrapped, runSearch. */

/* ---------- 1. STATS (appended to Wrapped view) ---------- */
function statsHTML(){
  const tracks=Object.entries(wrapped.tracks)
    .sort((a,b)=>b[1].plays-a[1].plays||b[1].secs-a[1].secs).slice(0,50);
  const artists=topEntries(wrapped.artists,10);
  const maxPlays=tracks.length?tracks[0][1].plays:1;

  const top50=tracks.length?tracks.map(([id,v],i)=>`
    <div class="rank stat-row">
      <span class="n">${i+1}</span>
      ${v.art?`<img src="${esc(v.art)}" alt="" loading="lazy">`:`<span class="noart">${noteSVG}</span>`}
      <span style="min-width:0"><b>${esc(v.title)}</b><span>${esc(v.artist)}</span>
      <span class="bar"><i style="width:${Math.max(4,Math.round(v.plays/maxPlays*100))}%"></i></span></span>
      <span class="mins"><b class="play-count">${v.plays}</b> play${v.plays===1?'':'s'}<br>${minsOf(v.secs)} min</span>
    </div>`).join('')
    :'<p style="color:var(--muted);font-size:14px;line-height:1.55">Play some songs and your top 50 fills in here.</p>';

  // listening clock: seconds per hour -> 24 bars
  const hours=Array.from({length:24},(_,h)=>wrapped.hours[h]||0);
  const maxH=Math.max(...hours,1);
  const clock=hours.map((v,h)=>{
    const label=((h%12)||12)+(h>=12?'p':'a');
    const peak=v===maxH&&v>0;
    return `<div class="clock-col" title="${label}: ${minsOf(v)} min">
      <span class="clock-bar ${peak?'peak':''}" style="height:${Math.max(3,Math.round(v/maxH*100))}%"></span>
      <span class="clock-label">${h%3===0?label:''}</span></div>`;
  }).join('');

  // last 7 days
  const days=[];
  for(let i=6;i>=0;i--){
    const d=new Date(); d.setDate(d.getDate()-i);
    const key=d.toISOString().slice(0,10);
    days.push({label:'SMTWTFS'[d.getDay()],plays:wrapped.days[key]||0,today:i===0});
  }
  const maxD=Math.max(...days.map(d=>d.plays),1);
  const week=days.map(d=>`<div class="week-col">
      <span class="week-bar ${d.today?'today':''}" style="height:${Math.max(4,Math.round(d.plays/maxD*100))}%"></span>
      <span class="clock-label">${d.label}</span>
      <span class="week-n">${d.plays||''}</span></div>`).join('');

  return `
    <div class="wrap-cols">
      <div class="wrap-box"><h3>Listening clock</h3>
        <div class="clock">${clock}</div>
        <p class="stat-note">Minutes by hour of day. Peak hour glows lime.</p></div>
      <div class="wrap-box"><h3>Last 7 days · ${streakDays()}-day streak</h3>
        <div class="week">${week}</div>
        <p class="stat-note">Plays per day. Keep the streak alive.</p></div>
    </div>
    <div class="wrap-box" style="margin-bottom:22px"><h3>Top artists · all time</h3>${rankRows(artists,false)}</div>
    <div class="wrap-box" style="margin-bottom:22px"><h3>Top 50 songs · all time</h3>${top50}</div>`;
}
const _renderWrapped=renderWrapped;
renderWrapped=function(){
  _renderWrapped();
  const body=document.getElementById('wrappedBody');
  if(body)body.insertAdjacentHTML('beforeend',statsHTML());
};

/* ---------- 2. SEARCH BY LYRIC ---------- */
let lyricIndex=null, lyricIndexPromise=null;
const normLyric=s=>s.toLowerCase().replace(/[^a-z0-9\s']/g,' ').replace(/\s+/g,' ').trim();
function buildLyricIndex(){
  if(lyricIndex)return Promise.resolve(lyricIndex);
  if(lyricIndexPromise)return lyricIndexPromise;
  lyricIndexPromise=Promise.all(
    Array.from({length:16},(_,i)=>fetch('lyrics-'+i+'.json').then(r=>r.ok?r.json():{}).catch(()=>({})))
  ).then(chunks=>{
    const byId={}; CATALOG.forEach(t=>byId[t.id]=t);
    const idx=[];
    chunks.forEach(chunk=>{
      Object.entries(chunk).forEach(([id,entry])=>{
        const track=byId[id]; if(!track||!entry.lines)return;
        entry.lines.forEach(([time,text])=>{
          const clean=String(text||'').trim();
          if(clean.length>2)idx.push({track,time,text:clean,norm:normLyric(clean)});
        });
      });
    });
    lyricIndex=idx;
    return idx;
  });
  return lyricIndexPromise;
}
async function lyricSearch(q){
  const box=document.getElementById('lyricResults');
  if(!box)return;
  const query=normLyric(q||'');
  if(query.length<4||query.split(' ').length<2){box.innerHTML='';return}
  const idx=await buildLyricIndex();
  // stale check: user kept typing
  const current=(document.getElementById('searchInput')||{}).value||'';
  if(normLyric(current)!==query)return;
  const words=query.split(' ');
  const scored=[];
  for(const line of idx){
    let score=0;
    if(line.norm.includes(query))score=100;
    else if(words.every(w=>line.norm.includes(w)))score=50;
    if(score)scored.push({line,score});
  }
  scored.sort((a,b)=>b.score-a.score);
  // one result per song, best line first
  const seen=new Set(),hits=[];
  for(const {line} of scored){
    if(seen.has(line.track.id))continue;
    seen.add(line.track.id); hits.push(line);
    if(hits.length>=8)break;
  }
  if(!hits.length){box.innerHTML='';return}
  LISTS['lyric']=hits.map(h=>h.track);
  const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const hl=text=>esc(text).replace(new RegExp('('+words.map(escRe).join('|')+')','gi'),'<mark>$1</mark>');
  box.innerHTML=`<div class="lyric-results">
    <div class="sec-head" style="margin-bottom:8px"><div><h2 style="font-size:19px">Lyrics match</h2>
    <p>Songs containing that line — tap to play</p></div></div>
    ${hits.map((h,i)=>`
      <div class="row lyric-row" data-row="lyric:${i}" role="button" tabindex="0">
        <span class="num lyric-quote">”</span>
        ${h.track.art?`<img src="${esc(h.track.art)}" alt="" loading="lazy">`:`<span class="noart">${noteSVG}</span>`}
        <span style="min-width:0"><b class="lyric-line">${hl(h.text)}</b>
        <span>${esc(h.track.title)} · ${esc(h.track.artist)}</span></span>
        <span class="tag full">LYRIC</span>
        <span></span><span></span>
      </div>`).join('')}
  </div>`;
}
const _runSearch=runSearch;
runSearch=async function(q){
  const p=_runSearch(q);
  lyricSearch(q).catch(()=>{});
  return p;
};
// warm the index on first search focus so results feel instant
document.addEventListener('focusin',e=>{
  if(e.target&&(e.target.id==='searchInput'||e.target.id==='searchInputMobile'))buildLyricIndex();
});
