/* FREEWAVE Round 2 concept: Blend with a friend + Lyric cards.
   Drop-in module: load AFTER app.js. Uses app globals (liked, followed,
   wrapped, CATALOG, playList, playlists, store, refreshAll, toast, esc).
   No server, no accounts: taste travels inside the link itself. */
(function(){
'use strict';
const $=s=>document.querySelector(s);
const byYt={}; CATALOG.forEach(t=>{if(t.yt)byYt[t.yt]=t});
const mainArtist=a=>(a||'').split(/ ft\.? | & |, | x /i)[0].trim();
const norm=a=>mainArtist(a).toLowerCase();

/* ---------- taste ---------- */
function myTaste(){
  const score={};
  const bump=(a,w)=>{const k=norm(a); if(k)score[k]=(score[k]||0)+w};
  (typeof liked!=='undefined'?liked:[]).forEach(t=>bump(t.artist,3));
  (typeof followed!=='undefined'?followed:[]).forEach(a=>bump(a,4));
  try{Object.entries(wrapped.artists||{}).forEach(([a,v])=>bump(a,Math.min(5,(v.plays||v.count||1))))}catch(e){}
  const artists=Object.entries(score).sort((a,b)=>b[1]-a[1]).slice(0,12)
    .map(([k])=>{const hit=CATALOG.find(t=>norm(t.artist)===k);return hit?mainArtist(hit.artist):k});
  const songs=(typeof liked!=='undefined'?liked:[]).filter(t=>t.yt).slice(0,30).map(t=>t.yt);
  return {artists,songs};
}
function blendLink(){
  const t=myTaste();
  if(!t.artists.length&&!t.songs.length)return null;
  const payload={v:1,artists:t.artists,songs:t.songs};
  return location.origin+location.pathname+'#blend='+
    btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
}
async function shareBlend(){
  const link=blendLink();
  if(!link){toast('Like a few songs or follow an artist first — then your Blend has something to mix');return}
  try{
    if(navigator.share){await navigator.share({title:'Blend with me on FREEWAVE',text:'See our taste match and get our merged playlist',url:link});return}
    throw 0;
  }catch(e){
    try{await navigator.clipboard.writeText(link);toast('Blend link copied — send it to a friend')}
    catch(e2){prompt('Copy your Blend link:',link)}
  }
}

/* ---------- home card ---------- */
function mountBlendCard(){
  if($('#blendSection'))return;
  const sec=document.createElement('section'); sec.id='blendSection';
  sec.innerHTML=`<div class="sec-head"><div><h2>Blend with a friend</h2>
    <p>One link. They open it, you both see your taste match and a playlist mixed from both of you. No account, nothing uploaded — your taste travels inside the link.</p></div></div>
    <div class="blend-card">
      <div class="blend-orbs"><span class="orb orb-you">You</span><span class="orb-link"></span><span class="orb orb-them">?</span></div>
      <div class="blend-card-copy"><b>Your taste, their taste, one playlist</b>
      <span id="blendCardSub">Built from your liked songs and followed artists.</span></div>
      <button class="btn btn-lime" id="blendCreateBtn">Create my Blend link</button>
    </div>`;
  const anchor=$('#publishedSection');
  if(anchor)anchor.before(sec); else document.querySelector('[data-pane="home"]')?.appendChild(sec);
  $('#blendCreateBtn').onclick=shareBlend;
  const t=myTaste();
  if(!t.artists.length&&!t.songs.length)
    $('#blendCardSub').textContent='Like a few songs first so your Blend has something to mix.';
}

/* ---------- blend result ---------- */
let blendTracks=[];
function matchPercent(theirs,mine){
  const A=new Set(theirs.artists.map(norm)), B=new Set(mine.artists.map(norm));
  const S=new Set(theirs.songs), T=new Set(mine.songs);
  const inter=(x,y)=>[...x].filter(v=>y.has(v)).length;
  const jac=(x,y)=>{const u=new Set([...x,...y]).size;return u?inter(x,y)/u:0};
  if(!B.size&&!T.size)return null;               // I have no taste yet
  const score=jac(A,B)*0.65+jac(S,T)*0.35;
  return Math.round(Math.min(99,Math.max(4,score*100+(inter(A,B)?18:0))));
}
function openBlend(data){
  const mine=myTaste();
  const theirs={artists:(data.artists||[]).slice(0,12),songs:(data.songs||[]).slice(0,30)};
  const pct=matchPercent(theirs,mine);
  const sharedArtists=theirs.artists.filter(a=>mine.artists.some(b=>norm(b)===norm(a)));
  const friendSongs=theirs.songs.map(id=>byYt[id]).filter(Boolean);
  const mySongs=mine.songs.map(id=>byYt[id]).filter(Boolean);
  // interleave theirs / mine, dedupe; shared songs first (both liked them)
  const seen=new Set(), merged=[];
  const push=(t,who)=>{if(t&&!seen.has(t.id)){seen.add(t.id);merged.push({t,who})}};
  friendSongs.filter(t=>mine.songs.includes(t.yt)).forEach(t=>push(t,'Both'));
  const max=Math.max(friendSongs.length,mySongs.length);
  for(let i=0;i<max;i++){push(friendSongs[i],'Them');push(mySongs[i],'You')}
  // top up from shared artists if the mix is thin
  if(merged.length<10){
    const pool=CATALOG.filter(t=>sharedArtists.some(a=>norm(t.artist)===norm(a)));
    for(const t of pool){if(merged.length>=16)break;push(t,'Both')}
  }
  blendTracks=merged.map(x=>x.t);
  const verdict=pct===null?'Like a few songs and open this link again to see your match'
    :pct>=75?'Same brain. This playlist basically made itself.'
    :pct>=50?'Strong overlap — easy listening for both of you.'
    :pct>=30?'Different lanes, good crossover. You will both find something new.'
    :'Opposites attract. This mix is a discovery machine.';
  let sheet=$('#blendSheet');
  if(!sheet){sheet=document.createElement('div');sheet.id='blendSheet';sheet.className='sheet-wrap';document.body.appendChild(sheet)}
  sheet.innerHTML=`<div class="sheet-backdrop" data-blend-close></div>
  <div class="sheet blend-sheet" role="dialog" aria-label="Blend result">
    <button class="icon-btn close-x" data-blend-close aria-label="Close">✕</button>
    <p class="sheet-kicker">FREEWAVE BLEND</p>
    <div class="blend-orbs big"><span class="orb orb-you">You</span>
      <span class="blend-pct">${pct===null?'—':pct+'%'}<small>match</small></span>
      <span class="orb orb-them">Them</span></div>
    <p class="blend-verdict">${esc(verdict)}</p>
    ${sharedArtists.length?`<p class="blend-shared">You both love <b>${esc(sharedArtists.slice(0,4).join(', '))}</b></p>`:''}
    <div class="blend-actions">
      <button class="btn btn-lime" id="blendPlay" ${blendTracks.length?'':'disabled'}>Play our Blend</button>
      <button class="btn btn-ghost" id="blendSave" ${blendTracks.length?'':'disabled'}>Save playlist</button>
      <button class="btn btn-ghost" id="blendBack">Send yours back</button>
    </div>
    <div class="rows blend-rows">${merged.length?merged.map((x,i)=>`
      <div class="row" data-blend-row="${i}" role="button" tabindex="0">
        <span class="num">${i+1}</span>
        ${x.t.art?`<img src="${esc(x.t.art)}" alt="" loading="lazy">`:'<span class="noart"></span>'}
        <span style="min-width:0"><b>${esc(x.t.title)}</b><span>${esc(x.t.artist)}</span></span>
        <span class="tag ${x.who==='Both'?'blend-both':x.who==='You'?'blend-you':'blend-them'}">${x.who.toUpperCase()}</span>
      </div>`).join('')
      :'<div class="empty"><b>Nothing to mix yet</b><p>This Blend link had no songs we recognise. Like some songs and trade links again.</p></div>'}
    </div>
  </div>`;
  sheet.classList.add('show');
  sheet.querySelectorAll('[data-blend-close]').forEach(el=>el.onclick=closeBlend);
  sheet.querySelectorAll('[data-blend-row]').forEach(el=>el.onclick=()=>playList(blendTracks,+el.dataset.blendRow));
  const play=$('#blendPlay'); if(play)play.onclick=()=>{closeBlend();playList(blendTracks,0)};
  const save=$('#blendSave'); if(save)save.onclick=()=>{
    playlists.unshift({name:'Our Blend'+(pct!==null?' · '+pct+'% match':''),tracks:blendTracks.slice()});
    store.set('fw_playlists',playlists); refreshAll(); closeBlend();
    if(typeof openPlaylist==='function')openPlaylist(0);
    toast('Blend saved to your playlists');
  };
  $('#blendBack').onclick=shareBlend;
}
function closeBlend(){$('#blendSheet')?.classList.remove('show')}
function importBlend(){
  if(!location.hash.startsWith('#blend='))return;
  try{
    const data=JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(7)))));
    history.replaceState(null,'',location.pathname);
    // give the vault a beat to decrypt so "my taste" is real
    setTimeout(()=>openBlend(data),700);
  }catch(e){toast('That Blend link looks broken')}
}

/* ---------- lyric cards ---------- */
let cardBlob=null, cardName='freewave-lyric.png';
function wrapText(ctx,text,maxW){
  const words=text.split(/\s+/),lines=[];let line='';
  for(const w of words){
    const test=line?line+' '+w:w;
    if(ctx.measureText(test).width>maxW&&line){lines.push(line);line=w}else line=test;
  }
  if(line)lines.push(line); return lines;
}
function loadImg(src,cors){
  return new Promise(res=>{
    if(!src)return res(null);
    const img=new Image(); if(cors)img.crossOrigin='anonymous';
    img.onload=()=>res(img); img.onerror=()=>res(null); img.src=src;
  });
}
async function drawLyricCard(line,track){
  const W=1080,H=1350,c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d');
  const grad=x.createLinearGradient(0,0,W,H);
  grad.addColorStop(0,'#1a2410');grad.addColorStop(.55,'#0a0a0b');grad.addColorStop(1,'#101408');
  x.fillStyle=grad;x.fillRect(0,0,W,H);
  const art=await loadImg(track.art,true)||await loadImg(track.art,false);
  if(art){
    try{
      x.save();x.filter='blur(60px) brightness(.55) saturate(1.2)';
      const s=Math.max(W/art.width,H/art.height)*1.3;
      x.drawImage(art,(W-art.width*s)/2,(H-art.height*s)/2,art.width*s,art.height*s);
      x.restore();
    }catch(e){/* tainted or no filter: gradient stays */}
  }
  x.fillStyle='rgba(5,6,5,.45)';x.fillRect(0,0,W,H);
  // small art thumb
  if(art){
    try{
      x.save();const r=28,tw=300,th=300,tx=(W-tw)/2,ty=150;
      x.beginPath();x.roundRect(tx,ty,tw,th,r);x.clip();
      const s=Math.max(tw/art.width,th/art.height);
      x.drawImage(art,tx+(tw-art.width*s)/2,ty+(th-art.height*s)/2,art.width*s,art.height*s);
      x.restore();
      x.strokeStyle='rgba(255,255,255,.25)';x.lineWidth=2;
      x.beginPath();x.roundRect(tx,ty,tw,th,r);x.stroke();
    }catch(e){}
  }
  x.textAlign='center';
  x.fillStyle='#c6f23a';x.font='800 34px Inter,system-ui,sans-serif';
  x.fillText('“',W/2,560);
  x.fillStyle='#ffffff';
  let size=76; x.font=`800 ${size}px Inter,system-ui,sans-serif`;
  let lines=wrapText(x,line,W-180);
  while(lines.length>4&&size>44){size-=8;x.font=`800 ${size}px Inter,system-ui,sans-serif`;lines=wrapText(x,line,W-180)}
  const lh=size*1.22; let y=640;
  lines.forEach(l=>{x.fillText(l,W/2,y);y+=lh});
  x.fillStyle='rgba(255,255,255,.92)';x.font='700 40px Inter,system-ui,sans-serif';
  x.fillText(track.title,W/2,H-240);
  x.fillStyle='rgba(255,255,255,.65)';x.font='500 34px Inter,system-ui,sans-serif';
  x.fillText(track.artist,W/2,H-188);
  const logo=await loadImg('assets/logo.png',false);
  if(logo){x.save();x.beginPath();x.roundRect(W/2-150,H-140,64,64,14);x.clip();x.drawImage(logo,W/2-150,H-140,64,64);x.restore()}
  x.textAlign='left';x.fillStyle='#ffffff';x.font='800 40px Inter,system-ui,sans-serif';
  x.fillText('FREEWAVE',W/2-66,H-94);
  return c;
}
async function openLyricCard(line){
  const t=typeof currentTrack==='function'?currentTrack():null;
  if(!t||!line||!line.trim())return;
  let sheet=$('#lyricCardSheet');
  if(!sheet){sheet=document.createElement('div');sheet.id='lyricCardSheet';sheet.className='sheet-wrap';document.body.appendChild(sheet)}
  sheet.innerHTML=`<div class="sheet-backdrop" data-card-close></div>
  <div class="sheet card-sheet" role="dialog" aria-label="Lyric card">
    <button class="icon-btn close-x" data-card-close aria-label="Close">✕</button>
    <p class="sheet-kicker">LYRIC CARD</p>
    <div class="lyric-card-preview" id="lyricCardPreview"><span>Making your card…</span></div>
    <div class="blend-actions">
      <button class="btn btn-lime" id="cardShare">Share</button>
      <button class="btn btn-ghost" id="cardDownload">Download PNG</button>
    </div>
  </div>`;
  sheet.classList.add('show');
  sheet.querySelectorAll('[data-card-close]').forEach(el=>el.onclick=()=>sheet.classList.remove('show'));
  const canvas=await drawLyricCard(line.trim(),t);
  cardName='freewave-'+t.title.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-lyric.png';
  canvas.toBlob(b=>{cardBlob=b},'image/png');
  const prev=$('#lyricCardPreview'); prev.innerHTML=''; prev.appendChild(canvas);
  $('#cardDownload').onclick=()=>{
    const a=document.createElement('a');a.download=cardName;a.href=canvas.toDataURL('image/png');a.click();
    toast('Lyric card downloaded');
  };
  $('#cardShare').onclick=async()=>{
    try{
      const blob=cardBlob||await new Promise(r=>canvas.toBlob(r,'image/png'));
      const file=new File([blob],cardName,{type:'image/png'});
      if(navigator.canShare&&navigator.canShare({files:[file]})){
        await navigator.share({files:[file],title:t.title+' — '+t.artist,text:'“'+line.trim()+'” · FREEWAVE'});
      }else{
        $('#cardDownload').click();
        toast('Sharing files is not supported here — downloaded instead');
      }
    }catch(e){/* user cancelled */}
  };
}
function mountLyricCardTaps(){
  document.addEventListener('click',e=>{
    const lineEl=e.target.closest('#lyricsBody .lyric-line');
    if(lineEl){openLyricCard(lineEl.textContent);return}
    const npLine=e.target.closest('#npLyricsLines span');
    if(npLine&&npLine.textContent&&!npLine.textContent.includes('tap to retry')&&!npLine.textContent.includes('Loading lyrics'))
      openLyricCard(npLine.textContent);
  });
  const sub=$('#lyricsSub');
  if(sub&&!$('#lyricCardHint')){
    const hint=document.createElement('span');hint.id='lyricCardHint';
    hint.textContent=' · tap a line to make a lyric card';
    sub.after(hint);
  }
}

/* ---------- boot ---------- */
function boot(){mountBlendCard();mountLyricCardTaps();importBlend()}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
window.addEventListener('hashchange',importBlend);
// expose for QA / future merge
window.FWBlend={myTaste,blendLink,openBlend,openLyricCard,shareBlend};
})();
