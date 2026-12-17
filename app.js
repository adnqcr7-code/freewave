/* iOS standalone reports short innerHeight; use true screen height */
(function(){function setH(){const standalone=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  const h=standalone?Math.max(screen.height,innerHeight):innerHeight;
  document.documentElement.style.setProperty('--real-h',h+'px');}
  setH();addEventListener('resize',setH);addEventListener('orientationchange',()=>setTimeout(setH,300));})();
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let audio=$('#audio');
const audioPlain=$('#audio'), audioEqEl=$('#audioEq');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=s=>{if(!isFinite(s)||s<0)s=0;const m=Math.floor(s/60),x=Math.floor(s%60);return m+':'+String(x).padStart(2,'0')};

/* ---------- encrypted per-device data vault ----------
   Every phone/browser gets its own vault. Nothing is sent to a server.
   Data (Wrapped, liked, playlists, stats) is AES-GCM encrypted
   before it touches storage. Default key lives in this device's IndexedDB;
   an optional PIN derives the key instead, so data is unreadable without it. */
const vaultCache={}; let vaultKey=null, vaultMode='device', vaultSalt=null, vaultSaveTimer=null;
const store={
  get(k,d){return k in vaultCache?vaultCache[k]:d},
  set(k,v){vaultCache[k]=v;scheduleVaultSave()}
};
const b64e=buf=>{const u=new Uint8Array(buf);let out='';for(let i=0;i<u.length;i+=32768)out+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(out)};
const b64d=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
function idbKey(mode,value){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('freewave-vault',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('keys');
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result, tx=db.transaction('keys',mode==='get'?'readonly':'readwrite');
      const storeObj=tx.objectStore('keys');
      const op=mode==='get'?storeObj.get('deviceKey'):storeObj.put(value,'deviceKey');
      op.onsuccess=()=>resolve(op.result); op.onerror=()=>reject(op.error);
    };
  });
}
async function deviceKey(){
  try{
    let key=await idbKey('get');
    if(!key){key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
      await idbKey('put',key);}
    return key;
  }catch{
    /* IndexedDB unavailable: fall back to a key kept apart from the data */
    let raw=localStorage.getItem('fw_device_key');
    if(!raw){const b=crypto.getRandomValues(new Uint8Array(32));raw=b64e(b.buffer);
      localStorage.setItem('fw_device_key',raw);}
    return crypto.subtle.importKey('raw',b64d(raw),{name:'AES-GCM'},false,['encrypt','decrypt']);
  }
}
async function pinKey(pin,salt){
  const base=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:210000,hash:'SHA-256'},
    base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function encryptVault(){
  if(!vaultKey)return;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=new TextEncoder().encode(JSON.stringify(vaultCache));
  const ct=await crypto.subtle.encrypt({name:'AES-GCM',iv},vaultKey,data);
  localStorage.setItem('fw_vault_v1',JSON.stringify({
    mode:vaultMode,salt:vaultSalt?b64e(vaultSalt.buffer):null,iv:b64e(iv.buffer),data:b64e(ct)}));
}
function scheduleVaultSave(){
  clearTimeout(vaultSaveTimer);
  vaultSaveTimer=setTimeout(()=>encryptVault().catch(()=>{}),250);
}
async function decryptVault(key,rec){
  const pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:b64d(rec.iv)},key,b64d(rec.data));
  return JSON.parse(new TextDecoder().decode(pt));
}
function vaultStatusUI(){
  const el=document.getElementById('vaultStatus'), btn=document.getElementById('pinBtn');
  if(el)el.textContent=vaultMode==='pin'
    ?'PIN-locked and encrypted on this phone — only you can open it'
    :'Encrypted on this phone — separate from every other user';
  if(btn)btn.textContent=vaultMode==='pin'?'Remove PIN lock':'Set a PIN lock';
}
function applyVaultToState(){
  liked=store.get('fw_liked',liked); playlists=store.get('fw_playlists',playlists);
  wrapped=store.get('fw_wrapped',wrapped); stats=store.get('fw_stats',stats);
  try{prefs=Object.assign({},CZ_DEFAULTS,prefs,store.get('fw_prefs',{}))}catch{}
  try{followed=store.get('fw_followed',followed)}catch{}
  try{eqGains=store.get('fw_eq',eqGains);crossfadeSec=store.get('fw_crossfade',crossfadeSec)}catch{}
  if(typeof applyPrefs==='function')applyPrefs();
  refreshAll(); vaultStatusUI();
  if(typeof loadIslamic==='function'&&(()=>{try{return !!prefs.islamic}catch{return false}})())
    loadIslamic().then(()=>{refreshAll(); if(typeof renderShelves==='function')renderShelves()});
  if(typeof importSharedPlaylist==='function')importSharedPlaylist();
  if(typeof importTogether==='function')importTogether();
  if(typeof renderPublished==='function')renderPublished();
  if(typeof radioUI==='function'){radioOn=store.get('fw_radio',false);radioUI()}
}
async function initVault(){
  let rec=null; try{rec=JSON.parse(localStorage.getItem('fw_vault_v1'))}catch{}
  if(rec&&rec.mode==='pin'){
    vaultMode='pin'; vaultSalt=b64d(rec.salt);
    const overlay=document.getElementById('unlockOverlay');
    overlay.style.display='grid';
    document.getElementById('unlockPin').focus();
    await new Promise(resolve=>{
      const tryUnlock=async()=>{
        const pin=document.getElementById('unlockPin').value;
        try{
          const key=await pinKey(pin,vaultSalt);
          Object.assign(vaultCache,await decryptVault(key,rec));
          vaultKey=key; overlay.style.display='none'; resolve();
        }catch{document.getElementById('unlockErr').textContent='Wrong PIN — try again.'}
      };
      document.getElementById('unlockBtn').onclick=tryUnlock;
      document.getElementById('unlockPin').addEventListener('keydown',e=>{if(e.key==='Enter')tryUnlock()});
    });
  }else if(rec){
    vaultKey=await deviceKey();
    try{Object.assign(vaultCache,await decryptVault(vaultKey,rec))}catch{}
  }else{
    /* migrate any old plain-text data into the encrypted vault, then erase it */
    ['fw_liked','fw_playlists','fw_wrapped','fw_stats'].forEach(k=>{
      try{const v=JSON.parse(localStorage.getItem(k)); if(v!=null)vaultCache[k]=v;}catch{}
      localStorage.removeItem(k);
    });
    localStorage.removeItem('fw_yt_key');
    vaultKey=await deviceKey();
    await encryptVault().catch(()=>{});
  }
  applyVaultToState();
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)encryptVault().catch(()=>{})});


let liked=store.get('fw_liked',[]), playlists=store.get('fw_playlists',[]),
    wrapped=store.get('fw_wrapped',null)||{tracks:{},artists:{},totalSecs:0,plays:0,skips:0,days:{},hours:{},months:{},since:Date.now()},
    stats=store.get('fw_stats',{plays:0,secs:0}), uploads=[],
    queue=[], qIndex=-1, shuffle=false, repeat=0, speeds=[0.5,0.75,1,1.25,1.5,2], speedI=2, sleepTimer=null;

/* Full songs from real artists, played through their official videos. */
/* CATALOG loaded from catalog.js */
let rotation=CATALOG.slice(0,15);
/* ---------- Islamic mode: halal lyric filter (flags precomputed from bundled lyrics) ---------- */
let ISLAMIC_BLOCKED=null;
async function loadIslamic(){
  if(ISLAMIC_BLOCKED)return;
  try{const r=await fetch('islamic.json');ISLAMIC_BLOCKED=(await r.json()).blocked||{}}
  catch{ISLAMIC_BLOCKED={}}
}
const islamicOn=()=>{try{return !!prefs.islamic}catch{return false}};
const blockedReasons=t=>(islamicOn()&&ISLAMIC_BLOCKED&&ISLAMIC_BLOCKED[t.id])||null;
const halalOnly=tracks=>(islamicOn()&&prefs.islamicMode==='block')?tracks.filter(t=>!blockedReasons(t)):tracks;

function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),2600)}
async function itunes(term,limit=25){
  const u='https://itunes.apple.com/search?term='+encodeURIComponent(term)+'&media=music&entity=song&limit='+limit;
  const r=await fetch(u); if(!r.ok) throw new Error('search failed');
  const j=await r.json();
  return (j.results||[]).filter(x=>x.previewUrl).map(x=>({
    id:'it'+x.trackId,title:x.trackName,artist:x.artistName,album:x.collectionName,
    art:(x.artworkUrl100||'').replace('100x100','600x600'),src:x.previewUrl,full:false,genre:x.primaryGenreName||''
  }));
}
const isLiked=id=>liked.some(t=>t.id===id);
const heartSVG='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 20.5C6 16.5 3 13.3 3 9.6 3 6.8 5.1 5 7.6 5c1.7 0 3.4.9 4.4 2.4C13 5.9 14.7 5 16.4 5 18.9 5 21 6.8 21 9.6c0 3.7-3 6.9-9 10.9z"/></svg>';
const plusSVG='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const playSVG='<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/></svg>';
const noteSVG='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V6l10-2v11"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="15" r="2.5"/></svg>';

function currentTrack(){return queue[qIndex]||null}
/* opts.compact: playlist-detail row (no number/tag, tighter grid)
   opts.trailing: extra HTML before </div> (e.g. remove button) */
function rowHTML(t,i,listName,opts={}){
  const playing=currentTrack()&&currentTrack().id===t.id&&typeof isPlaying==='function'&&isPlaying();
  return `<div class="row ${blockedReasons(t)?'row-blocked':''} ${currentTrack()&&currentTrack().id===t.id?'playing':''}" data-row="${listName}:${i}"${opts.compact?' style="grid-template-columns:52px 1fr auto auto auto"':''} role="button" tabindex="0">
    ${opts.compact?'':`<span class="num">${playing?'<span class="eq"><i></i><i></i><i></i></span>':i+1}</span>`}
    ${t.art?`<img src="${esc(t.art)}" alt="" loading="lazy">`:`<span class="noart">${noteSVG}</span>`}
    <span style="min-width:0"><b>${esc(t.title)}</b><span><span class="artist-link" data-artist-link="${esc(t.artist)}">${esc(t.artist)}</span>${t.album?' · '+esc(t.album):''}</span></span>
    ${opts.compact?'':blockedReasons(t)?`<span class="tag blocked-tag">${prefs.islamicMode==='block'?'BLOCKED':'WARNING'} · ISLAMIC MODE</span>`:`<span class="tag ${t.full?'full':''}">${t.full?'FULL SONG':'PREVIEW 0:30'}</span>`}
    <button class="icon-btn ${isLiked(t.id)?'liked':''}" data-like="${listName}:${i}" title="Like">${heartSVG}</button>
    <button class="icon-btn" data-add="${listName}:${i}" title="Add to playlist">${plusSVG}</button>
    ${opts.trailing||''}
  </div>`;
}
const LISTS={};
function renderRows(el,tracks,listName,emptyHTML){
  LISTS[listName]=tracks;
  el.innerHTML=tracks.length?tracks.map((t,i)=>rowHTML(t,i,listName)).join(''):emptyHTML;
}
function renderCards(el,tracks,listName){
  LISTS[listName]=tracks;
  el.innerHTML=tracks.map((t,i)=>`<button class="card ${currentTrack()&&currentTrack().id===t.id?'playing':''}" data-row="${listName}:${i}">
    <span class="art">${t.art?`<img src="${esc(t.art)}" alt="" loading="lazy">`:''}
    <span class="eq"><i></i><i></i><i></i></span><span class="fab">${playSVG}</span></span>
    <b>${esc(t.title)}</b><span class="artist artist-link" data-artist-link="${esc(t.artist)}">${esc(t.artist)}</span></button>`).join('');
}
function refreshAll(){
  renderRows($('#rotationRows'),rotation,'rotation','<div class="empty"><b>Loading your rotation…</b></div>');
  renderRows($('#libraryRows'),uploads,'uploads',
    `<div class="empty"><b>No files yet</b><p>Drop MP3s anywhere on this page, or tap Add music. Your files play full-length — no ads, no limits.</p><button class="btn btn-lime" data-upload>Add music</button></div>`);
  renderRows($('#likedRows'),liked,'liked',
    `<div class="empty"><b>Nothing liked yet</b><p>Tap the heart on any song and it lands here.</p></div>`);
  renderPlaylists(); renderHomePlaylists(); renderRecent(); renderMixes(); renderContinue(); renderHomeChips(); renderQuick(); renderAlbumsLike(); if(typeof renderMadeForYou==='function')renderMadeForYou(); if(typeof renderNasheed==='function')renderNasheed(); applyPrefs(); updateStats(); markPlaying();
}
function renderPlaylists(){
  $('#sidePlaylists').innerHTML=playlists.map((p,i)=>{
    const a=p.tracks[0]&&p.tracks[0].art;
    return `<button data-open-playlist="${i}"><span class="thumb">${a?`<img src="${esc(a)}" alt="">`:noteSVG}</span><span>${esc(p.name)}<small>${p.tracks.length} song${p.tracks.length===1?'':'s'}</small></span></button>`;
  }).join('');
  $('#playlistBlocks').innerHTML=playlists.length?playlists.map((p,i)=>`
    <section><div class="sec-head"><div><h2 style="font-size:20px">${esc(p.name)}</h2><p>Playlist</p></div>
    <button class="btn btn-ghost" data-play-playlist="${i}">Play</button></div>
    <div class="rows" id="plRows${i}"></div></section>`).join('')
    :`<div class="empty"><b>No playlists yet</b><p>Tap + on any song to start one.</p></div>`;
  playlists.forEach((p,i)=>renderRows($('#plRows'+i),p.tracks,'pl'+i,'<div class="empty"><b>Empty playlist</b><p>Add songs with the + button.</p></div>'));
}
function updateStats(){$('#statPlays').textContent=stats.plays;$('#statMins').textContent=Math.round(stats.secs/60)}
function markPlaying(){
  // lightweight: re-render visible lists' playing state
  $$('.row,.card').forEach(el=>{
    const [list,i]=(el.dataset.row||'').split(':'); const t=(LISTS[list]||[])[+i];
    el.classList.toggle('playing',!!(t&&currentTrack()&&t.id===currentTrack().id));
  });
}

/* ---------- playback ---------- */
function showIslamicWarning(t,reasons,onPlay){
  document.querySelector('.warn-overlay')?.remove();
  const ov=document.createElement('div');
  ov.className='warn-overlay';
  ov.innerHTML=`<div class="warn-card" role="alertdialog" aria-label="Islamic mode warning">
    <div class="warn-icon"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.5 20h19L12 3z"/><path d="M12 10v4.5"/><circle cx="12" cy="17.2" r=".4" fill="currentColor"/></svg></div>
    <h3>Islamic mode warning</h3>
    <p><span class="warn-song">${esc(t.title)}</span> by ${esc(t.artist)} has lyrics that may not be halal:</p>
    <div class="warn-reasons">${reasons.map(r=>`<span>${esc(r)}</span>`).join('')}</div>
    <div class="warn-actions">
      <button class="warn-skip">Skip song</button>
      <button class="warn-play">Play anyway</button>
    </div></div>`;
  document.body.appendChild(ov);
  ov.querySelector('.warn-skip').onclick=()=>ov.remove();
  ov.querySelector('.warn-play').onclick=()=>{ov.remove();onPlay()};
  ov.onclick=e=>{if(e.target===ov)ov.remove()};
}
function playList(tracks,index){
  if(!tracks.length)return;
  const tapped=tracks[index];
  const reasons=tapped&&blockedReasons(tapped);
  if(reasons){
    if(prefs.islamicMode==='block'){
      toast('Blocked by Islamic mode — lyrics contain '+reasons.join(', ')+'.');
      return;
    }
    showIslamicWarning(tapped,reasons,()=>{queue=tracks.slice();qIndex=index;startCurrent()});
    return;
  }
  const clean=halalOnly(tracks);
  queue=clean.slice(); qIndex=Math.max(0,clean.indexOf(tapped)); startCurrent();
}
/* Two engines: official-video player for full songs, audio element for files/previews. */
let engine='audio', ytPlayer=null, ytReady=false, ytPending=null, secsThisPlay=0;
let playRequest=0, playbackTimeout, recoveryTimer, failedAttempts=0;
let countedRequest=false, playbackFailed=false, apiScript=null;
function playbackStatus(label){
  const detail=$('#nowBox span[data-status]');
  if(detail)detail.textContent=label||detail.dataset.status;
}
function confirmPlayback(){
  clearTimeout(playbackTimeout);
  clearTimeout(recoveryTimer);
  playbackFailed=false;
  failedAttempts=0;
  if(!countedRequest&&currentTrack()){
    countedRequest=true;
    stats.plays++;store.set('fw_stats',stats);updateStats();
    recordPlay(currentTrack());renderRecent();
  }
  playbackStatus('');
  setPlayIcon(true);
}
function playbackError(message,skip=true){
  if(playbackFailed)return;
  playbackFailed=true;
  clearTimeout(playbackTimeout);
  ytPending=null;
  stopOverlap();
  setPlayIcon(false);
  const canSkip=skip&&failedAttempts<2&&qIndex+1<queue.length&&repeat!==2;
  playbackStatus(message+(canSkip?' · Skipping…':' · Press play to retry'));
  toast(message+(canSkip?' · Trying the next track':' · Press play to retry'));
  if(canSkip){
    const request=playRequest;
    recoveryTimer=setTimeout(()=>{
      if(request!==playRequest||!playbackFailed)return;
      failedAttempts++;
      qIndex++;
      startCurrent(false,true);
    },1200);
  }
}
function loadVideoAPI(){
  if(window.YT?.Player){window.onYouTubeIframeAPIReady();return}
  if(apiScript)return;
  apiScript=document.createElement('script');
  apiScript.src='https://www.youtube.com/iframe_api';
  apiScript.onerror=()=>{
    apiScript.remove();apiScript=null;
    if(engine==='yt'&&!ytReady)playbackError('YouTube is unreachable',false);
  };
  document.head.appendChild(apiScript);
}
window.onYouTubeIframeAPIReady=function(){
  if(ytPlayer)return;
  ytPlayer=new YT.Player('ytPlayer',{width:'100%',height:'100%',
    playerVars:{playsinline:1,rel:0,modestbranding:1},
    events:{
      onReady:()=>{
        ytReady=true;ytPlayer.setVolume(Math.round(baseVolume*100));
        if(engine==='yt'&&ytPending){
          ytPlayer.loadVideoById(ytPending);ytPending=null;
          ytPlayer.setPlaybackRate(speeds[speedI]);
        }
      },
      onStateChange:e=>{
        if(engine!=='yt'||!ytReady)return;
        const id=ytPlayer.getVideoData?.().video_id;
        if(id&&id!==currentTrack()?.yt)return;
        if(e.data===YT.PlayerState.PLAYING)confirmPlayback();
        if(e.data===YT.PlayerState.BUFFERING)playbackStatus('Buffering…');
        if(e.data===YT.PlayerState.PAUSED&&countedRequest){playbackStatus('');setPlayIcon(false)}
        if(e.data===YT.PlayerState.ENDED&&countedRequest){
          if(repeat===0&&qIndex===queue.length-1&&!shuffle){if(radioOn)radioNext();else setPlayIcon(false);return}
          next(true);
        }
      },
      onAutoplayBlocked:()=>{if(engine==='yt'){clearTimeout(playbackTimeout);playbackStatus('Press play to start');setPlayIcon(false)}},
      onError:e=>{
        if(engine!=='yt')return;
        const id=ytPlayer.getVideoData?.().video_id;
        if(id&&id!==currentTrack()?.yt)return;
        playbackError(e.data===153?'Video player unavailable':'Video unavailable',e.data!==153);
      }
    }});
};
function setPlayIcon(playing){
  $('#playIcon').innerHTML=playing
    ?'<rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/>'
    :'<path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/>';
  document.body.classList.toggle('playing',playing);
  markPlaying();
}
function isPlaying(){
  if(engine==='yt')return !!(ytPlayer&&ytReady&&ytPlayer.getPlayerState&&ytPlayer.getPlayerState()===1);
  return !audio.paused;
}
function pauseCurrent(){
  clearTimeout(playbackTimeout);clearTimeout(recoveryTimer);
  stopOverlap();
  if(engine==='yt'){
    if(ytReady)ytPlayer.pauseVideo();
    else{ytPending=null;playbackFailed=true}
  }else audio.pause();
  playbackStatus('Paused');
  setPlayIcon(false);
}
function playDirect(){
  const request=playRequest;
  if(eqCtx?.state==='suspended')eqCtx.resume().catch(()=>{});
  audio.play().catch(err=>{
    if(request!==playRequest||err.name==='AbortError')return;
    if(err.name==='NotAllowedError')playbackError('Playback needs permission',false);
    else playbackError('Audio unavailable');
  });
}
function startCurrent(overlap=false,recovering=false){
  const t=currentTrack(); if(!t)return;
  clearTimeout(playbackTimeout);clearTimeout(recoveryTimer);
  stopOverlap();
  if(!recovering)failedAttempts=0;
  playbackFailed=false;countedRequest=false;
  ytPending=null;
  const request=++playRequest;
  playbackTimeout=setTimeout(()=>{
    if(request!==playRequest||countedRequest)return;
    if(engine==='yt'&&!ytReady){
      apiScript?.remove();apiScript=null;
      if(ytPlayer){ytPlayer.destroy();ytPlayer=null}
    }
    if(engine==='audio')audio.pause();
    if(engine==='yt'&&ytReady)ytPlayer.stopVideo();
    playbackError('Loading timed out',false);
  },18000);
  secsThisPlay=0;
  if(historyQueue!==queue){historyQueue=queue;playHistory=[]}
  if(playHistory[playHistory.length-1]!==qIndex){playHistory.push(qIndex);if(playHistory.length>200)playHistory.shift()}
  if(t.yt){
    engine='yt'; audio.pause();
    $('#ytCard').classList.add('show');
    if(ytReady){ytPlayer.loadVideoById(t.yt);ytPlayer.setPlaybackRate(speeds[speedI])}
    else{ytPending=t.yt;loadVideoAPI()}
  }else{
    engine='audio';
    videoOpen=false; applyVideoVisibility();
    $('#ytCard').classList.remove('show');
    if(ytPlayer&&ytReady)ytPlayer.pauseVideo();
    const outgoing=audio;
    if(!overlap)outgoing.pause();
    const local=t.src?.startsWith('blob:');
    audio=local?audioEqEl:audioPlain;
    if(overlap&&outgoing===audio)audio=local?secondLocal:secondPlain;
    bindAudio(audio);initEq();
    audio.src=t.src||'';
    audio.playbackRate=speeds[speedI];audio.volume=baseVolume;
    if(overlap)beginOverlap(outgoing);
    playDirect();
  }
  updateMediaSession(t);updatePlayerLike();loadLyrics(t);applyVideoVisibility();
  document.body.classList.add('has-track'); tintFromArt(t); syncNowPlaying();
  $('#nowBox').innerHTML=`${t.art?`<img src="${esc(t.art)}" alt="">`:`<span class="noart">${noteSVG}</span>`}
    <div style="min-width:0"><b>${esc(t.title)}</b><span data-status="${esc(t.artist)} · ${t.yt?'Full song · official video':t.full?'Full song':'Free preview'}">Loading…</span></div>`;
  document.title='▶ '+t.title+' — FREEWAVE';
  setPlayIcon(false);
}
function togglePlay(){
  if(!currentTrack()){if(rotation.length)playList(rotation,0);return}
  if(playbackFailed){startCurrent();return}
  if(isPlaying()){pauseCurrent();return}
  if(engine==='yt'){
    if(ytReady)ytPlayer.playVideo();
    else toast('Connecting to YouTube…');
  }else playDirect();
}
function next(auto){
  if(!queue.length)return;
  if(!auto&&countedRequest&&currentTrack()&&secsThisPlay<25){
    const stats=wrapped.tracks[currentTrack().id];
    if(stats)stats.skips=(stats.skips||0)+1;
    wrapped.skips++;saveWrapped();
  }
  if(auto&&repeat===2){
    if(engine==='yt'&&ytPlayer&&ytReady){ytPlayer.seekTo(0);ytPlayer.playVideo()}
    else{audio.currentTime=0;playDirect()}
    return;
  }
  if(shuffle&&queue.length>1){
    if(shuffleBag.queue!==queue||shuffleBag.left.size===0){
      shuffleBag.queue=queue;
      shuffleBag.left=new Set(queue.map((_,i)=>i).filter(i=>i!==qIndex));
    }
    const left=[...shuffleBag.left];
    // spread artists: prefer songs whose artist isn't the current artist
    const curArtist=(currentTrack()?.artist||'').toLowerCase();
    const spread=left.filter(i=>!(queue[i].artist||'').toLowerCase().includes(curArtist.split(' ')[0]||'\0'));
    const pool=spread.length?spread:left;
    qIndex=pool[Math.floor(Math.random()*pool.length)];
    shuffleBag.left.delete(qIndex);
  }
  else qIndex=(qIndex+1)%queue.length;
  startCurrent();
}
let shuffleBag={queue:null,left:new Set()}, historyQueue=null, playHistory=[];
function prev(){
  if(!queue.length)return;
  const cur=engine==='yt'?(ytReady ? ytPlayer.getCurrentTime() : 0):audio.currentTime;
  if(cur>3&&(engine!=='yt'||ytReady)){ engine==='yt'?ytPlayer.seekTo(0):audio.currentTime=0; return; }
  if(playHistory.length>1){playHistory.pop();qIndex=playHistory[playHistory.length-1]}
  else qIndex=(qIndex-1+queue.length)%queue.length;
  startCurrent();
}
function bindAudio(el){
  if(el.dataset.bound)return; el.dataset.bound='1';
  const active=()=>engine==='audio'&&audio===el;
  el.addEventListener('playing',()=>{if(active()&&!el.paused)confirmPlayback()});
  el.addEventListener('waiting',()=>{if(active()&&!playbackFailed)playbackStatus('Buffering…')});
  el.addEventListener('error',()=>{if(active()&&el.error)playbackError('Audio unavailable')});
  el.addEventListener('pause',()=>{if(active()&&el.paused){stopOverlap();setPlayIcon(false)}});
  el.addEventListener('seeking',()=>{if(active())stopOverlap()});
  el.addEventListener('timeupdate',()=>{if(active())checkOverlap()});
  el.addEventListener('ended',()=>{
    if(!active()||!el.ended)return;
    stopOverlap();
    if(repeat===0&&qIndex===queue.length-1&&!shuffle){if(radioOn)radioNext();else setPlayIcon(false);return}
    next(true);
  });
}
bindAudio(audioPlain); bindAudio(audioEqEl);
let lastTick=0;
setInterval(()=>{
  let cur=0,dur=0;
  if(engine==='yt'&&ytPlayer&&ytReady&&currentTrack()){cur=ytPlayer.getCurrentTime()||0;dur=ytPlayer.getDuration()||0}
  else if(engine==='audio'){cur=audio.currentTime;dur=audio.duration||0}
  else return;
  $('#tCur').textContent=fmt(cur); $('#tDur').textContent=fmt(dur);
  if(dur&&document.activeElement!==$('#seekBar'))$('#seekBar').value=Math.round(cur/dur*1000);
  if(dur)$('#seekBar').style.setProperty('--p',(cur/dur*100)+'%');
  const now=Date.now();
  if(now-lastTick>5000&&isPlaying()){stats.secs+=5;store.set('fw_stats',stats);updateStats();lastTick=now}
  if(countedRequest&&isPlaying()&&currentTrack())recordSecond(currentTrack());
  if('mediaSession' in navigator&&dur>0&&navigator.mediaSession.setPositionState){
    try{navigator.mediaSession.setPositionState({duration:dur,playbackRate:speeds[speedI],position:Math.min(cur,dur)})}catch{}
  }
},500);
$('#playBtn').onclick=togglePlay;
$('#nextBtn').onclick=()=>next(false);
$('#prevBtn').onclick=prev;
$('#shuffleBtn').onclick=e=>{shuffle=!shuffle;e.currentTarget.classList.toggle('on',shuffle);toast(shuffle?'Shuffle on':'Shuffle off')};
$('#repeatBtn').onclick=e=>{repeat=(repeat+1)%3;e.currentTarget.classList.toggle('on',repeat>0);toast(['Repeat off','Repeat all','Repeat one'][repeat])};
$('#seekBar').oninput=e=>{
  const frac=e.target.value/1000;
  if(engine==='yt'&&ytPlayer&&ytReady&&ytPlayer.getDuration())ytPlayer.seekTo(frac*ytPlayer.getDuration(),true);
  else if(audio.duration)audio.currentTime=frac*audio.duration;
};
$('#volBar').oninput=e=>{baseVolume=e.target.value/100;if(overlapState)mixOverlap();else audio.volume=baseVolume;if(ytPlayer&&ytReady)ytPlayer.setVolume(+e.target.value)};
let baseVolume=.85, crossfadeSec=0;
audio.volume=baseVolume;
$('#speedBtn').onclick=e=>{speedI=(speedI+1)%speeds.length;audio.playbackRate=speeds[speedI];
  if(ytPlayer&&ytReady)ytPlayer.setPlaybackRate(speeds[speedI]);
  e.currentTarget.textContent=speeds[speedI]+'×';toast('Speed '+speeds[speedI]+'× — free, obviously')};
$('#sleepBtn').onclick=e=>{
  const mins=[0,15,30,60]; const cur=e.currentTarget.dataset.mins?+e.currentTarget.dataset.mins:0;
  const m=mins[(mins.indexOf(cur)+1)%mins.length]; e.currentTarget.dataset.mins=m;
  clearTimeout(sleepTimer);
  e.currentTarget.textContent=m?('Sleep '+m+'m'):'Sleep'; e.currentTarget.classList.toggle('on',!!m);
  if(m){sleepTimer=setTimeout(()=>{pauseCurrent();toast('Sleep timer — music paused')},m*60000);toast('Music stops in '+m+' minutes')}
  else toast('Sleep timer off');
};
document.addEventListener('keydown',e=>{
  if(/INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();togglePlay()}
  if(e.key==='ArrowRight')next(false);
  if(e.key==='ArrowLeft')prev();
});


/* ---------- Wrapped: listening data, on-device only ---------- */
function saveWrapped(){store.set('fw_wrapped',wrapped)}
function recordPlay(t){
  wrapped.plays++;
  const tr=wrapped.tracks[t.id]||(wrapped.tracks[t.id]={title:t.title,artist:t.artist,art:t.art||'',plays:0,secs:0});
  tr.plays++; tr.title=t.title; tr.artist=t.artist; tr.lastPlayed=Date.now(); if(t.art)tr.art=t.art; if(t.yt)tr.yt=t.yt; if(t.src&&!t.yt)tr.src=t.src; tr.full=!!t.full;
  const ar=wrapped.artists[t.artist]||(wrapped.artists[t.artist]={plays:0,secs:0,art:t.art||''});
  ar.plays++; if(t.art&&!ar.art)ar.art=t.art;
  const d=new Date(), day=d.toISOString().slice(0,10);
  wrapped.days[day]=(wrapped.days[day]||0)+1;
  recap.logMonth(t,d,0);
  saveWrapped();
}
let wrappedSaveTick=0;
function recordSecond(t){
  secsThisPlay+=0.5;
  wrapped.totalSecs+=0.5;
  const tr=wrapped.tracks[t.id]; if(tr)tr.secs+=0.5;
  const ar=wrapped.artists[t.artist]; if(ar)ar.secs+=0.5;
  const d=new Date();
  wrapped.hours[d.getHours()]=(wrapped.hours[d.getHours()]||0)+0.5;
  const mk=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  wrapped.months[mk]=(wrapped.months[mk]||0)+0.5;
  recap.logMonth(t,d,0.5);
  if(++wrappedSaveTick>=20){wrappedSaveTick=0;saveWrapped();
    if(!$('[data-pane="wrapped"]').hidden)renderWrapped();}
}
const minsOf=secs=>Math.round(secs/60);
function topEntries(obj,n){return Object.entries(obj).sort((a,b)=>b[1].secs-a[1].secs||b[1].plays-a[1].plays).slice(0,n)}
function streakDays(){
  let streak=0;const d=new Date();
  if(!wrapped.days[d.toISOString().slice(0,10)])d.setDate(d.getDate()-1);
  while(wrapped.days[d.toISOString().slice(0,10)]){streak++;d.setDate(d.getDate()-1)}
  return streak;
}
function rankRows(entries,isTrack){
  if(!entries.length)return '<p style="color:var(--muted);font-size:14px;line-height:1.55">Play some songs and this fills in.</p>';
  const max=entries[0][1].secs||1;
  return entries.map(([name,v],i)=>`<div class="rank"><span class="n">${i+1}</span>
    ${v.art?`<img src="${esc(v.art)}" alt="">`:`<span class="noart">${noteSVG}</span>`}
    <span style="min-width:0"><b>${esc(isTrack?v.title:name)}</b><span>${esc(isTrack?v.artist:v.plays+' plays')}</span>
    <span class="bar"><i style="width:${Math.max(4,Math.round(v.secs/max*100))}%"></i></span></span>
    <span class="mins">${minsOf(v.secs)} min</span></div>`).join('');
}
function renderWrapped(){
  recap.update();
  const artists=topEntries(wrapped.artists,5), tracks=topEntries(wrapped.tracks,5);
  const totalMin=minsOf(wrapped.totalSecs);
  const monthNames=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const topMonth=Object.entries(wrapped.months).sort((a,b)=>b[1]-a[1])[0];
  const topHour=Object.entries(wrapped.hours).sort((a,b)=>b[1]-a[1])[0];
  const hourLabel=topHour?((+topHour[0]%12)||12)+' '+(+topHour[0]>=12?'PM':'AM'):'—';
  $('#wrappedBody').innerHTML=`
    <div class="wrap-grid">
      <div class="wrap-stat"><b>${totalMin.toLocaleString()}</b><span>minutes listened${totalMin>=60?' · '+(totalMin/60).toFixed(1)+' hours':''}</span></div>
      <div class="wrap-stat"><b>${wrapped.plays}</b><span>songs played · ${Object.keys(wrapped.tracks).length} different tracks</span></div>
      <div class="wrap-stat"><b>${Object.keys(wrapped.artists).length}</b><span>artists in your rotation</span></div>
      <div class="wrap-stat"><b>${streakDays()}</b><span>day listening streak · ${wrapped.skips} skips</span></div>
    </div>
    <div class="wrap-cols">
      <div class="wrap-box"><h3>Top artists</h3>${rankRows(artists,false)}</div>
      <div class="wrap-box"><h3>Top songs</h3>${rankRows(tracks,true)}</div>
    </div>
    <div class="wrap-cols">
      <div class="wrap-box"><h3>Your listening personality</h3><p class="persona">${wrapped.plays?recap.personality().map(esc).join(" · "):'Play your first song and we will figure you out.'}</p></div>
      <div class="wrap-box"><h3>When you listen</h3>
        <p style="color:var(--muted);line-height:1.7;font-size:14.5px">
        Biggest month: <b style="color:var(--text)">${topMonth?monthNames[+topMonth[0].slice(5)-1]+' · '+minsOf(topMonth[1])+' min':'—'}</b><br>
        Peak hour: <b style="color:var(--text)">${hourLabel}</b><br>
        Counting since: <b style="color:var(--text)">${new Date(wrapped.since).toLocaleDateString()}</b></p></div>
    </div>`;
}
$('#exportData').onclick=()=>{
  const blob=new Blob([JSON.stringify(wrapped,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='freewave-my-data.json';a.click();
};
$('#deleteData').onclick=()=>{
  if(!confirm('Delete all your FREEWAVE listening data from this device?'))return;
  wrapped={tracks:{},artists:{},totalSecs:0,plays:0,skips:0,days:{},hours:{},months:{},since:Date.now()};
  stats={plays:0,secs:0};store.set('fw_stats',stats);saveWrapped();updateStats();renderWrapped();
  toast('Listening data deleted');
};
/* ---------- background play: lock-screen controls ---------- */
function updateMediaSession(t){
  if(!('mediaSession' in navigator))return;
  try{
    navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:t.artist,album:'FREEWAVE',
      artwork:t.art?[{src:new URL(t.art,location.href).href,sizes:'480x480',type:'image/jpeg'}]:[]});
    navigator.mediaSession.setActionHandler('play',()=>{if(!isPlaying())togglePlay()});
    navigator.mediaSession.setActionHandler('pause',()=>pauseCurrent());
    navigator.mediaSession.setActionHandler('nexttrack',()=>next(false));
    navigator.mediaSession.setActionHandler('previoustrack',()=>prev());
    navigator.mediaSession.setActionHandler('seekto',e=>{
      if(engine==='yt'&&ytPlayer&&ytReady)ytPlayer.seekTo(e.seekTime,true);
      else audio.currentTime=e.seekTime;
    });
  }catch{}
}
if('serviceWorker' in navigator&&location.protocol==='https:'){
  let swReloaded=false;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{
    if(swReloaded||!navigator.serviceWorker.controller||currentTrack())return;
    swReloaded=true;location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(reg=>{
    document.addEventListener('visibilitychange',()=>{
      if(document.visibilityState==='visible')reg.update().catch(()=>{});
    });
  }).catch(()=>{});
}
/* video is OFF by default — only the Watch button shows it, right where the song is */
let videoOpen=false;
function applyVideoVisibility(){
  const t=currentTrack();
  const watching=videoOpen&&t&&t.yt;
  $('#ytCard').classList.toggle('watching',!!watching);
  const label=watching?'Hide video':'Watch';
  $('#watchBtn').textContent=label;
  $('#watchBtn').classList.toggle('on',!!watching);
  const m=$('#mWatchBtn'); if(m){m.textContent=label;m.classList.toggle('on',!!watching)}
}
function toggleVideo(){
  const t=currentTrack();
  if(!t||!t.yt){toast('Play a song first — Watch shows its video');return}
  videoOpen=!videoOpen;
  if(videoOpen){$('#queuePanel').classList.remove('show');$('#lyricsPanel').classList.remove('show')}
  applyVideoVisibility();
}
$('#watchBtn').onclick=toggleVideo;
$('#mWatchBtn').onclick=toggleVideo;
$('#ytToggle').onclick=()=>{videoOpen=false;applyVideoVisibility()};
$('#ytClose').onclick=()=>{videoOpen=false;applyVideoVisibility()};


/* ---------- playlists, queue, recent, radio, lyrics ---------- */
let openPlaylistIndex=-1;
function openPlaylist(i){
  const pl=playlists[i]; if(!pl)return;
  openPlaylistIndex=i;
  const art=pl.tracks[0]&&pl.tracks[0].art;
  const totalMin=pl.tracks.length;
  $('#playlistDetail').innerHTML=`
    <div class="pl-head">
      ${art?`<img src="${esc(art)}" alt="">`:`<span class="noart">${noteSVG}</span>`}
      <div style="min-width:0">
        <div class="eyebrow">Playlist</div>
        <h2>${esc(pl.name)}</h2>
        <p>${totalMin} song${totalMin===1?'':'s'} · saved on this phone, encrypted</p>
      </div>
    </div>
    <div class="pl-actions">
      <button class="btn btn-lime" id="plPlay">${playSVG} Play</button>
      <button class="btn btn-ghost" id="plShuffle">Shuffle play</button>
      <button class="btn btn-ghost" id="plAddSongs">+ Add songs</button>
      <button class="btn btn-ghost" id="plShare">Share playlist</button>
      <button class="btn btn-ghost" id="plTogether">Listen together</button>
      <button class="btn btn-ghost" id="plPublish">Publish</button>
      <button class="btn btn-ghost" id="plRename">Rename</button>
      <button class="btn btn-ghost" id="plDelete">Delete</button>
    </div>
    <div class="rows" id="plDetailRows"></div>`;
  LISTS['pldetail']=pl.tracks;
  $('#plDetailRows').innerHTML=pl.tracks.length?pl.tracks.map((t,ti)=>
    rowHTML(t,ti,'pldetail',{compact:true,
      trailing:`<button class="icon-btn" data-remove-from-playlist="${i}:${ti}" title="Remove from playlist">✕</button>`})
  ).join(''):'<div class="empty"><b>No songs yet</b><p>Tap + on any song anywhere and pick this playlist.</p></div>';
  $('#plPlay').onclick=()=>pl.tracks.length?playList(pl.tracks,0):toast('Playlist is empty');
  $('#plShuffle').onclick=()=>{if(!pl.tracks.length)return toast('Playlist is empty');
    shuffle=true;$('#shuffleBtn').classList.add('on');
    playList(pl.tracks,Math.floor(Math.random()*pl.tracks.length))};
  $('#plAddSongs').onclick=()=>openAddSongs(i);
  $('#plRename').onclick=()=>{
    const name=prompt('New playlist name',pl.name); if(!name||!name.trim())return;
    pl.name=name.trim();store.set('fw_playlists',playlists);refreshAll();openPlaylist(i);toast('Renamed');
  };
  $('#plDelete').onclick=()=>{
    if(!confirm('Delete playlist "'+pl.name+'"?'))return;
    playlists.splice(i,1);store.set('fw_playlists',playlists);refreshAll();showView('library');toast('Playlist deleted');
  };
  $('#plShare').onclick=async()=>{
    const payload={name:pl.name,tracks:pl.tracks.filter(t=>t.yt||t.src).map(t=>({title:t.title,artist:t.artist,yt:t.yt||null,src:t.yt?null:t.src,art:t.art&&t.art.startsWith('http')?t.art:null,full:!!t.full}))};
    const link=location.origin+location.pathname+'#shared='+btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
    try{await navigator.clipboard.writeText(link);toast('Share link copied — anyone opening it gets this playlist')}
    catch{prompt('Copy your playlist link:',link)}
  };
  $('#plTogether').onclick=()=>startTogether(pl.name,pl.tracks);
  $('#plPublish').onclick=()=>publishPlaylist(pl);
  showView('playlist');
}
function importSharedPlaylist(){
  if(!location.hash.startsWith('#shared='))return;
  try{
    const data=JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(8)))));
    const tracks=(data.tracks||[]).map(t=>({id:t.yt?'yt'+t.yt:'sh'+Math.random().toString(36).slice(2,9),
      title:t.title,artist:t.artist,yt:t.yt||undefined,src:t.src||undefined,full:!!t.full,
      album:'Shared playlist',art:t.art||(t.yt?'https://i.ytimg.com/vi/'+t.yt+'/hqdefault.jpg':'')}));
    if(!tracks.length)return;
    playlists.unshift({name:(data.name||'Shared playlist')+' (shared)',tracks});
    store.set('fw_playlists',playlists);refreshAll();
    history.replaceState(null,'',location.pathname);
    openPlaylist(0);toast('Shared playlist added to your library');
  }catch{}
}
function renderHomePlaylists(){
  const sec=$('#homePlaylistsSection'); if(!sec)return;
  sec.hidden=!playlists.length;
  $('#homePlaylistCards').innerHTML=playlists.map((pl,i)=>{
    const art=pl.tracks[0]&&pl.tracks[0].art;
    return `<button class="card" data-open-playlist="${i}">
      <span class="art">${art?`<img src="${esc(art)}" alt="" loading="lazy">`:''}<span class="fab">${playSVG}</span></span>
      <b>${esc(pl.name)}</b><span class="artist">Playlist</span></button>`;
  }).join('');
}
function renderRecent(){
  const sec=$('#recentSection'); if(!sec)return;
  const recent=Object.entries(wrapped.tracks)
    .filter(([,v])=>v.lastPlayed&&(v.yt||v.src))
    .sort((a,b)=>b[1].lastPlayed-a[1].lastPlayed).slice(0,5)
    .map(([id,v])=>({id,title:v.title,artist:v.artist,art:v.art||'',yt:v.yt,src:v.src,full:!!v.full,album:'Recently played'}));
  sec.hidden=!recent.length;
  if(recent.length)renderRows($('#recentRows'),recent,'recent','');
}
function renderQueue(){
  $('#queueSub').textContent=queue.length
    ?(qIndex+1)+' of '+queue.length+' · tap a song to jump to it'
    :'Nothing queued yet. Tap + on any song → Add to queue.';
  $('#queueList').innerHTML=queue.map((t,i)=>`
    <div class="q-row ${i===qIndex?'now':''}" data-queue-jump="${i}" role="button" tabindex="0">
      ${t.art?`<img src="${esc(t.art)}" alt="">`:`<span class="noart">${noteSVG}</span>`}
      <span style="min-width:0"><b>${esc(t.title)}</b><span>${esc(t.artist)}${i===qIndex?' · now playing':''}</span></span>
      <span class="q-move">${i===qIndex?'':`<button class="icon-btn" data-queue-move="${i}:-1" title="Move up" ${i===qIndex+1?'disabled style="opacity:.25"':''}>↑</button><button class="icon-btn" data-queue-move="${i}:1" title="Move down" ${i===queue.length-1?'disabled style="opacity:.25"':''}>↓</button>`}</span>
      ${i===qIndex?'<span></span>':`<button class="icon-btn" data-queue-remove="${i}" title="Remove from queue">✕</button>`}
    </div>`).join('');
}
$('#queueBtn').onclick=()=>{renderQueue();
  $('#lyricsPanel').classList.remove('show');$('#queuePanel').classList.toggle('show')};
$('#clearQueueBtn').onclick=()=>{
  const cur=currentTrack(); queue=cur?[cur]:[]; qIndex=cur?0:-1; renderQueue(); toast('Queue cleared');
};
function updatePlayerLike(){
  const btn=$('#playerLike'),t=currentTrack();
  btn.innerHTML=heartSVG;
  btn.classList.toggle('liked',!!(t&&isLiked(t.id)));
  btn.style.opacity=t?'1':'.35';
}
$('#playerLike').onclick=()=>{const t=currentTrack();if(t){toggleLike(t);updatePlayerLike()}};
updatePlayerLike();
/* radio: keep playing similar songs when the queue runs out */
let radioOn=store.get('fw_radio',false);
function radioUI(){$('#radioBtn').classList.toggle('on',radioOn)}
$('#radioBtn').onclick=()=>{radioOn=!radioOn;store.set('fw_radio',radioOn);radioUI();
  toast(radioOn?'Radio on — more like this keeps playing':'Radio off')};
radioUI();
function similarSongs(t,exclude){
  const cats=new Set(typeof songCats==='function'?songCats(t):[t.tag]);
  const mainArtist=(t.artist||'').split(/ ft\.? | feat\.? | & |, /i)[0].trim().toLowerCase();
  return halalOnly(CATALOG)
    .filter(x=>x.id!==t.id&&!exclude.has(x.id))
    .map(x=>{
      let score=0;
      const xc=typeof songCats==='function'?songCats(x):[x.tag];
      xc.forEach(c=>{if(cats.has(c))score+=3});
      const xa=(x.artist||'').toLowerCase();
      if(mainArtist&&xa.includes(mainArtist))score+=5;
      if(t.tag&&x.tag===t.tag)score+=2;
      return {x,score:score+Math.random()*2};
    })
    .filter(o=>o.score>2)
    .sort((a,b)=>b.score-a.score)
    .map(o=>o.x);
}
async function radioNext(){
  const t=currentTrack(); if(!t)return false;
  const seen=new Set(queue.map(x=>x.id));
  const pool=similarSongs(t,seen);
  if(pool.length){
    const picks=pool.slice(0,5);
    picks.forEach(p=>queue.push(p));
    qIndex=queue.length-picks.length; startCurrent(); renderQueue();
    toast('More like this: '+picks[0].title+' — '+picks[0].artist); return true;
  }
  try{
    const more=(await audiusSearch(t.artist)).filter(x=>!seen.has(x.id));
    if(more.length){queue.push(more[0]);qIndex=queue.length-1;startCurrent();renderQueue();return true}
  }catch{}
  return false;
}
/* lyrics via LRCLIB, synced when available */
let lyricLines=[],lyricsForId=null;
let currentLyrics=[];
/* Lyrics timing: official videos often have an intro before the song starts,
   so auto-shift by (video length - song length) + a manual per-song tweak. */
function lyricOffset(){
  const t=currentTrack(); if(!t||!lyricLines.length)return 0;
  const manual=(store.get('fw_lyric_offsets',{})[t.id])||0;
  return bakedOffset+manual;
}
let bakedOffset=0;
function showLyrics(t,lines,synced,offset){
  bakedOffset=offset||0;
  lyricLines=synced?lines:[];
  currentLyrics=lines;
  $('#lyricsSub').innerHTML=esc(t.artist)+(synced?' · synced lyrics':' · lyrics')+
    (synced?' <span class="lyric-sync"><button data-lyric-shift="-0.5" title="Lyrics earlier">−0.5s</button><button data-lyric-shift="0.5" title="Lyrics later">+0.5s</button></span>':'');
  $('#lyricsBody').innerHTML=lines.map((l,i)=>`<div class="lyric-line" data-lyric="${i}">${esc(l.text)}</div>`).join('');
}
function parseLyrics(j){
  if(!j||j.instrumental)return null;
  if(j.syncedLyrics){
    const lines=j.syncedLyrics.split('\n').map(line=>{
      const m=line.match(/\[(\d+):([\d.]+)\]\s*(.*)/);
      return m?{time:+m[1]*60+parseFloat(m[2]),text:m[3]}:null;
    }).filter(x=>x&&x.text);
    if(lines.length)return{lines,synced:true};
  }
  const plain=(j.plainLyrics||'').split('\n').filter(Boolean).map(text=>({time:-1,text}));
  return plain.length?{lines:plain,synced:false}:null;
}
async function fetchLyrics(t){
  const cleanArtist=t.artist.split(/ ft\.? | & |, /)[0].trim();
  const cleanTitle=t.title.replace(/\s*[\(\[].*?[\)\]]/g,'').replace(/\s*-\s*(official|audio|video|lyrics).*$/i,'').trim();
  const tries=[
    'https://lrclib.net/api/get?artist_name='+encodeURIComponent(cleanArtist)+'&track_name='+encodeURIComponent(cleanTitle),
    'https://lrclib.net/api/search?q='+encodeURIComponent(cleanArtist+' '+cleanTitle),
    'https://lrclib.net/api/search?q='+encodeURIComponent(cleanTitle),
  ];
  for(const url of tries){
    try{
      const r=await fetch(url); if(!r.ok)continue;
      const j=await r.json();
      if(Array.isArray(j)){
        const scored=j.map(x=>({x,score:(x.syncedLyrics?2:0)+
          (x.artistName&&x.artistName.toLowerCase().includes(cleanArtist.toLowerCase().split(' ')[0])?2:0)+
          (x.trackName&&x.trackName.toLowerCase()===cleanTitle.toLowerCase()?2:0)}))
          .sort((a,b)=>b.score-a.score);
        for(const {x} of scored){const parsed=parseLyrics(x);if(parsed)return parsed}
      }else{
        const parsed=parseLyrics(j); if(parsed)return parsed;
      }
    }catch{}
  }
  return null;
}
const lyricsChunks={};
async function bundledLyrics(id){
  let h=0; for(const c of id)h=(h*31+c.charCodeAt(0))%16;
  try{
    if(!lyricsChunks[h]){
      const r=await fetch(location.pathname.replace(/[^/]*$/,'')+'lyrics-'+h+'.json',{cache:'no-store'});
      if(!r.ok)return null;
      lyricsChunks[h]=await r.json();
    }
    const hit=lyricsChunks[h][id];
    if(hit)return{synced:hit.synced,offset:hit.offset||0,lines:hit.lines.map(([time,text])=>({time,text}))};
  }catch{}
  return null;
}
let lyricsFailed=false;
async function loadLyrics(t){
  if(!t||lyricsForId===t.id)return;
  lyricsForId=t.id; lyricLines=[]; currentLyrics=[]; lyricsFailed=false;
  $('#lyricsTitle').textContent=t.title;
  $('#lyricsSub').textContent=t.artist+' · loading lyrics…';
  $('#lyricsBody').innerHTML='';
  try{
    const bundled=await bundledLyrics(t.id);
    if(lyricsForId!==t.id)return;
    if(bundled&&Array.isArray(bundled.lines)&&bundled.lines.length){
      showLyrics(t,bundled.lines,bundled.synced,bundled.offset);return;
    }
    const cache=store.get('fw_lyrics_cache',{});
    const hit=cache[t.id];
    if(hit&&Array.isArray(hit.lines)&&hit.lines.length){
      showLyrics(t,hit.lines,hit.synced);return;
    }
    const found=await fetchLyrics(t);
    if(lyricsForId!==t.id)return;
    if(found&&Array.isArray(found.lines)&&found.lines.length){
      showLyrics(t,found.lines,found.synced);
      cache[t.id]=found;
      const keys=Object.keys(cache);
      if(keys.length>60)delete cache[keys[0]];
      store.set('fw_lyrics_cache',cache);
    }else{
      lyricsForId=''; lyricsFailed=true;
      $('#lyricsSub').innerHTML='No lyrics found for this one yet. '+
        '<a style="color:var(--lime);font-weight:700" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query='+
        encodeURIComponent(t.artist+' '+t.title+' lyrics')+'">Find a lyrics video on YouTube</a>';
      updateLyricsPreview(0,true);
    }
  }catch(e){
    lyricsForId=''; lyricsFailed=true;
    updateLyricsPreview(0,true);
  }
}
$('#lyricsBtn').onclick=()=>{
  $('#queuePanel').classList.remove('show');
  const panel=$('#lyricsPanel'); panel.classList.toggle('show');
  if(panel.classList.contains('show')&&currentTrack())loadLyrics(currentTrack());
};
setInterval(()=>{
  if(document.hidden||!lyricLines.length||!$('#lyricsPanel').classList.contains('show'))return;
  let cur=0;
  if(engine==='yt'&&ytPlayer&&ytReady)cur=ytPlayer.getCurrentTime()||0;
  else cur=audio.currentTime||0;
  let active=-1;
  const _off=lyricOffset(); lyricLines.forEach((l,i)=>{if(cur-_off>=l.time)active=i});
  $$('#lyricsBody .lyric-line').forEach((el,i)=>{
    const on=i===active;
    if(on&&!el.classList.contains('on'))el.scrollIntoView({block:'center',behavior:'smooth'});
    el.classList.toggle('on',on);
  });
},600);


/* ---------- big library: genres, ready playlists, browse ---------- */
/* categories come from freewave-filter.js: artist map + title rules + library tag,
   so a song can live in several categories at once (Weeknd = R&B + Pop + Late Night) */
const GENRES=[
  ['hiphop','Hip-Hop Heat'],
  ['pop','Pop Hits'],
  ['rock','Rock'],['kpop','K-pop'],
  ['rnb','R&B'],
  ['latenight','Late Night'],
  ['sad','In Your Feelings'],
  ['electronic','Electronic Energy'],
  ['party','Party'],
  ['workout','Hype & Workout'],
  ['chill','Chill & Slow'],
  ['throwback','Throwbacks'],
];
const songCats=t=>t.categories||(t.categories=window.FreewaveFilter?FreewaveFilter.categorize(t,{minScore:3,max:3}):[t.tag]);
const genreTracks=g=>halalOnly(CATALOG).filter(t=>g==='workout'?(songCats(t).includes('workout')||songCats(t).includes('hype')):songCats(t).includes(g));
const READY=[
  {name:'Top Hits',desc:'The biggest songs, ready to go',tracks:()=>genreTracks('pop').slice(0,25),bg:'linear-gradient(140deg,#7c2d12,#431407)'},
  {name:'Night Drive',desc:'Weeknd, X, Juice — late night mode',tracks:()=>genreTracks('latenight').slice(0,25),bg:'linear-gradient(140deg,#1e1b4b,#0f0a2e)'},
  {name:'Hip-Hop Heat',desc:'Drake, Kendrick, Travis and more',tracks:()=>genreTracks('hiphop').slice(0,25),bg:'linear-gradient(140deg,#3f3f46,#18181b)'},
  {name:'Electronic Energy',desc:'Alan Walker, Avicii, Garrix',tracks:()=>genreTracks('electronic').slice(0,25),bg:'linear-gradient(140deg,#164e63,#082f3a)'},
  {name:'Chill & Slow',desc:'Slow it down',tracks:()=>genreTracks('chill').slice(0,25),bg:'linear-gradient(140deg,#365314,#1a2e05)'},
  {name:'Throwbacks',desc:'Songs everybody knows',tracks:()=>genreTracks('throwback').slice(0,25),bg:'linear-gradient(140deg,#701a3a,#2e0a1a)'},
];
function renderReadyAndShelves(){
  $('#genreShelves').innerHTML=GENRES.map(([g,name])=>{
    const tracks=genreTracks(g).slice(0,18);
    LISTS['genre-'+g]=tracks;
    return `<section>
      <div class="sec-head"><div><h2>${esc(name)}</h2><p>Full songs, free</p></div>
      <button class="btn btn-ghost" data-genre-play="${g}">Play all</button></div>
      <div class="shelf" id="shelf-${g}"></div>
    </section>`;
  }).join('');
  GENRES.forEach(([g])=>renderCards($('#shelf-'+g),genreTracks(g).slice(0,18),'genre-'+g));
  window._renderShelves=arguments.callee;
}
document.addEventListener('click',e=>{
  const rp=e.target.closest('[data-ready-play]');
  if(rp){const r=READY[+rp.dataset.readyPlay];playList(r.tracks(),0);toast('Playing '+r.name);return}
  const rs=e.target.closest('[data-ready-save]');
  if(rs){const r=READY[+rs.dataset.readySave];
    playlists.unshift({name:r.name,tracks:r.tracks()});
    store.set('fw_playlists',playlists);refreshAll();toast(r.name+' saved to your playlists');return}
  const gp=e.target.closest('[data-genre-play]');
  if(gp){playList(genreTracks(gp.dataset.genrePlay),0);return}
  const chip=e.target.closest('[data-browse-genre]');
  if(chip){browseGenre=chip.dataset.browseGenre;browseShown=40;renderBrowse();return}
});
let browseGenre='all',browseShown=40;
function renderBrowse(){
  const chips=[['all','All songs'],['new','New arrivals'],...GENRES.map(([g,n])=>[g,n])];
  $('#browseChips').innerHTML=chips.map(([g,n])=>
    `<button class="chip ${browseGenre===g?'on':''}" data-browse-genre="${g}">${esc(n)}</button>`).join('');
  const all=browseGenre==='all'?halalOnly(CATALOG):
    browseGenre==='new'?halalOnly(NEW_TRACKS):
      genreTracks(browseGenre);
  $('#browseCount').textContent=all.length+' songs';
  renderRows($('#browseRows'),all.slice(0,browseShown),'browse-'+browseGenre,'');
  LISTS['browse-'+browseGenre]=all;
  $('#browseMore').hidden=browseShown>=all.length;
}
$('#browseMore').onclick=()=>{browseShown+=60;renderBrowse()};
renderReadyAndShelves(); renderBrowse();


/* phone action strip: same controls as desktop, reachable on mobile */
document.querySelectorAll('#mobileActions [data-proxy]').forEach(b=>{
  b.onclick=()=>{
    document.getElementById(b.dataset.proxy).click();
    syncMobileActions();
  };
});
$('#mLikeBtn').onclick=()=>{const t=currentTrack();if(t){toggleLike(t);updatePlayerLike();syncMobileActions()}};
function syncMobileActions(){
  $('#mRadioBtn').classList.toggle('on',typeof radioOn!=='undefined'&&radioOn);
  $('#mShuffleBtn').classList.toggle('on',shuffle);
  $('#mRepeatBtn').classList.toggle('on',repeat>0);
  const t=currentTrack();
  $('#mLikeBtn').classList.toggle('on',!!(t&&isLiked(t.id)));
  $('#mLikeBtn').textContent=t&&isLiked(t.id)?'Liked':'Like';
}
setInterval(()=>{if(!document.hidden&&innerWidth<=760)syncMobileActions()},1200);
const seekMobile=$('#seekBarMobile');
seekMobile.addEventListener('input',()=>{
  const dur=engine==='yt'&&ytPlayer&&ytReady?ytPlayer.getDuration():audio.duration;
  if(!dur)return;
  const target=seekMobile.value/1000*dur;
  if(engine==='yt'&&ytPlayer&&ytReady)ytPlayer.seekTo(target,true);
  else audio.currentTime=target;
});
setInterval(()=>{
  if(document.hidden||innerWidth>760||!currentTrack())return;
  let cur=0,dur=0;
  if(engine==='yt'&&ytPlayer&&ytReady){cur=ytPlayer.getCurrentTime()||0;dur=ytPlayer.getDuration()||0}
  else{cur=audio.currentTime||0;dur=audio.duration||0}
  if(dur>0&&document.activeElement!==seekMobile)seekMobile.value=Math.round(cur/dur*1000);
  if(dur>0)seekMobile.style.setProperty('--p',(cur/dur*100)+'%');
},600);


/* ---------- redesign: dynamic tint + full-screen Now Playing ---------- */
function tintFromArt(t){
  if(!t)return;
  const root=document.documentElement.style;
  root.removeProperty('--song-accent');
  root.removeProperty('--tint');
  const img=new Image(); img.crossOrigin='anonymous';
  img.onerror=()=>{
    img.onerror=null;
    if(currentTrack()?.id===t.id)img.src=fallbackCover(t.id);
  };
  img.onload=()=>{
    if(currentTrack()?.id!==t.id)return;
    root.setProperty('--ambient-art','url('+JSON.stringify(img.src)+')');
    try{
      const c=document.createElement('canvas'); c.width=c.height=24;
      const x=c.getContext('2d'); x.drawImage(img,0,0,24,24);
      const d=x.getImageData(0,0,24,24).data;
      let r=0,g=0,b=0,n=0;
      for(let i=0;i<d.length;i+=16){r+=d[i];g+=d[i+1];b+=d[i+2];n++}
      r=Math.round(r/n);g=Math.round(g/n);b=Math.round(b/n);
      const max=Math.max(r,g,b,1), boost=150/max;
      r=Math.min(255,Math.round(r*boost));g=Math.min(255,Math.round(g*boost));b=Math.min(255,Math.round(b*boost));
      document.documentElement.style.setProperty('--tint',`rgba(${r},${g},${b},.24)`);
      root.setProperty('--song-accent','rgb('+[r,g,b].map(v=>Math.round(98+v*.98)).join(',')+')');
      const lum=(0.299*r+0.587*g+0.114*b)/255;
      document.documentElement.style.setProperty('--lyrics-bg',`rgb(${r},${g},${b})`);
      document.documentElement.style.setProperty('--lyrics-ink',lum>0.55?'#101208':'#ffffff');
    }catch{}
  };
  img.src=t.art||fallbackCover(t.id);
}
const NP_ICONS={
  shuffle:'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h4l10 10h4m0 0-3-3m3 3-3 3M3 17h4l2.5-2.5M13.5 9.5 17 6h4m0 0-3-3m3 3-3 3"/></svg>',
  prev:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 5.5v13c0 .8-.9 1.3-1.6.9l-8-6.5a1.1 1.1 0 0 1 0-1.8l8-6.5c.7-.4 1.6.1 1.6.9z"/><rect x="4.5" y="5" width="3" height="14" rx="1"/></svg>',
  next:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 5.5v13c0 .8.9 1.3 1.6.9l8-6.5a1.1 1.1 0 0 0 0-1.8l-8-6.5C5.9 4.2 5 4.7 5 5.5z"/><rect x="16.5" y="5" width="3" height="14" rx="1"/></svg>',
  repeat:'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2.5 3.5 3.5L17 9.5"/><path d="M3.5 12V9.5A3.5 3.5 0 0 1 7 6h13.5M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12v2.5A3.5 3.5 0 0 1 17 18H3.5"/></svg>',
  play:'<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/></svg>',
  pause:'<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
};
$('#npShuffle').innerHTML=NP_ICONS.shuffle;
$('#npPrev').innerHTML=NP_ICONS.prev;
$('#npNext').innerHTML=NP_ICONS.next;
$('#npSleepBtn').innerHTML='<svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2.5h6"/></svg>';
const CHECK_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m4.5 12.5 5 5 10-11"/></svg>';
const PLUS_SVG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
function syncNowPlaying(){
  const t=currentTrack(); if(!t)return;
  $('#npTitle').textContent=t.title;
  $('#npArtist').textContent=t.artist;
  $('#npArtist').dataset.artistLink=t.artist;
  $('#npArtist').classList.add('artist-link');
  $('#npArt').innerHTML=`<div class="vinyl"><span class="label">${t.art?`<img src="${esc(t.art)}" alt="">`:''}</span><span class="hole"></span></div>
  <svg class="tonearm" viewBox="0 0 100 100"><circle cx="82" cy="18" r="11" fill="#26262a" stroke="rgba(255,255,255,.25)"/><circle cx="82" cy="18" r="4" fill="#c6f23a"/><path d="M82 18 L34 74" stroke="#d8d5cc" stroke-width="3.4" stroke-linecap="round"/><rect x="24" y="70" width="16" height="9" rx="2.5" transform="rotate(50 32 74)" fill="#26262a" stroke="rgba(255,255,255,.3)"/></svg>`;
  buildWave(t);
  $('#npLike').classList.toggle('liked',isLiked(t.id));
  $('#npLike').innerHTML=isLiked(t.id)?CHECK_SVG:PLUS_SVG;
  $('#npShuffle').classList.toggle('on',shuffle);
  $('#npRepeatChip').classList.toggle('on',repeat>0);
  $('#npRadioPill').classList.toggle('on',typeof radioOn!=='undefined'&&radioOn);
  $('#npSpeed').textContent=$('#speedBtn').textContent;
  $('#npPlay').dataset.icon=isPlaying()?'pause':'play';
  $('#npPlay').innerHTML=NP_ICONS[$('#npPlay').dataset.icon];
}
function openNowPlaying(){
  $('#artSwitch').textContent=document.body.dataset.np==='vinyl'?'Cover':'Vinyl';
  if(!currentTrack())return;
  loadLyrics(currentTrack());
  syncNowPlaying();
  $('#nowPlaying').hidden=false;
}
function closeNowPlaying(){$('#nowPlaying').hidden=true}
$('#nowBox').onclick=openNowPlaying;
$('#npClose').onclick=closeNowPlaying;
$('#npPlay').onclick=()=>{togglePlay();setTimeout(syncNowPlaying,120)};
$('#npPrev').onclick=()=>prev();
$('#npNext').onclick=()=>next(false);
$('#npShuffle').onclick=()=>{$('#shuffleBtn').click();syncNowPlaying()};
$('#npSleepBtn').onclick=()=>{$('#sleepBtn').click()};
$('#npRemove').onclick=()=>{const t=currentTrack();
  if(t&&isLiked(t.id)){toggleLike(t);updatePlayerLike();syncNowPlaying();toast('Removed from Liked Songs')}};
$('#npShare').onclick=async()=>{
  const t=currentTrack(); if(!t)return;
  const link=t.yt?'https://www.youtube.com/watch?v='+t.yt:location.href;
  const data={title:t.title+' — '+t.artist,text:'Listen to '+t.title+' by '+t.artist+' on FREEWAVE',url:link};
  try{if(navigator.share)await navigator.share(data);
    else{await navigator.clipboard.writeText(link);toast('Song link copied')}}
  catch{}
};
$('#npLyricsCard').onclick=()=>{
  closeNowPlaying();
  $('#queuePanel').classList.remove('show');
  $('#lyricsPanel').classList.add('show');
  if(currentTrack())loadLyrics(currentTrack());
};
$('#npLike').onclick=()=>{const t=currentTrack();if(t){toggleLike(t);updatePlayerLike();syncNowPlaying()}};
document.querySelectorAll('[data-np]').forEach(b=>{
  b.onclick=()=>{
    const id=b.dataset.np;
    if(id==='queueBtn'||id==='lyricsBtn'||id==='watchBtn')closeNowPlaying();
    document.getElementById(id).click();
    setTimeout(syncNowPlaying,60);
  };
});
function buildWave(t){
  let seed=0; for(const c of (t.id||t.title))seed=(seed*31+c.charCodeAt(0))>>>0;
  const rnd=()=>{seed=(seed*1103515245+12345)>>>0;return seed/4294967296};
  let bars=''; for(let i=0;i<56;i++){const h=18+Math.round(rnd()*82);bars+=`<i style="height:${h}%"></i>`}
  let w=$('#npWave'); if(!w){w=document.createElement('div');w.id='npWave';w.className='wave';$('#npSeek').before(w)}
  w.innerHTML=bars;
}
function paintWave(p){const bars=$$('#npWave i');const n=Math.round(p*bars.length);bars.forEach((b,i)=>b.classList.toggle('on',i<n))}
$('#npSeek').addEventListener('input',e=>{
  const dur=engine==='yt'&&ytPlayer&&ytReady?ytPlayer.getDuration():audio.duration;
  if(!dur)return;
  const target=e.target.value/1000*dur;
  if(engine==='yt'&&ytPlayer&&ytReady)ytPlayer.seekTo(target,true);
  else audio.currentTime=target;
});
setInterval(()=>{
  if(document.hidden||$('#nowPlaying').hidden)return;
  let cur=0,dur=0;
  if(engine==='yt'&&ytPlayer&&ytReady){cur=ytPlayer.getCurrentTime()||0;dur=ytPlayer.getDuration()||0}
  else{cur=audio.currentTime||0;dur=audio.duration||0}
  $('#npCur').textContent=fmt(cur);
  $('#npDur').textContent=dur>0?'-'+fmt(Math.max(0,dur-cur)):'0:00';
  if(dur>0&&document.activeElement!==$('#npSeek')){
    $('#npSeek').value=Math.round(cur/dur*1000);
    $('#npSeek').style.setProperty('--p',(cur/dur*100)+'%'); paintWave(cur/dur);
  }
  const icon=isPlaying()?'pause':'play';
  if($('#npPlay').dataset.icon!==icon){
    $('#npPlay').innerHTML=NP_ICONS[icon];
    $('#npPlay').dataset.icon=icon;
  }
  if(!$('#nowPlaying').classList.contains('focus-listening'))updateLyricsPreview(cur);
},600);
let lyricsPreviewFor='', lyricsPreviewActive=-1;
function updateLyricsPreview(cur){
  const track=$('#npLyricsLines'); if(!track)return;
  const t=currentTrack();
  const key=(t?t.id:'')+'|'+currentLyrics.length+'|'+(lyricsFailed?'f':'');
  if(key!==lyricsPreviewFor){
    lyricsPreviewFor=key; lyricsPreviewActive=-1;
    track.style.transition='none';
    track.style.transform='translateY(0)';
    track.innerHTML=currentLyrics.length
      ? currentLyrics.map((l,i)=>`<span class="${!lyricLines.length&&i<3?'on':''}">${esc(l.text)}</span>`).join('')
      : (lyricsFailed?'<span class="on">Lyrics didn’t load — tap to retry</span>':'<span class="on">Loading lyrics…</span>');
    requestAnimationFrame(()=>{track.style.transition=''});
  }
  if(!currentLyrics.length||!lyricLines.length)return;
  let active=0;
  const _off=lyricOffset(); lyricLines.forEach((l,i)=>{if(cur-_off>=l.time)active=i});
  if(active===lyricsPreviewActive)return;
  lyricsPreviewActive=active;
  const spans=track.children;
  for(let i=0;i<spans.length;i++)spans[i].classList.toggle('on',i===active);
  const el=spans[active]; if(!el)return;
  // keep the line being sung near the top; everything slides up, next lines enter below
  const prev=spans[Math.max(0,active-1)];
  const y=active===0?0:prev.offsetTop;
  track.style.transform=`translateY(${-y}px)`;
}
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')closeNowPlaying();
});


/* ---------- smart mixes, continue listening, EQ + crossfade ---------- */
function seededShuffle(list,seed){
  const a=list.slice(); let x=seed||1;
  const rnd=()=>{x=(x*1103515245+12345)%2147483648;return x/2147483648};
  for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
}
const MIXES=[
  {name:'Late Night Drive',desc:'R&B and late-night mode',cats:['latenight','rnb'],bg:'linear-gradient(140deg,#1e1b4b,#0f0a2e)'},
  {name:'Gym',desc:'Hype, hip-hop, no skips',cats:['workout','hype','hiphop'],bg:'linear-gradient(140deg,#7f1d1d,#2a0a0a)'},
  {name:'Focus',desc:'Chill and slow, stay locked in',cats:['chill','focus','lofi'],bg:'linear-gradient(140deg,#164e63,#082f3a)'},
  {name:'Party Starters',desc:'Turn it up',cats:['party'],bg:'linear-gradient(140deg,#701a3a,#2e0a1a)'},
  {name:'Sad Hours',desc:'In your feelings, on purpose',cats:['sad'],bg:'linear-gradient(140deg,#312e81,#141126)'},
  {name:'Feel Good',desc:'Pop hits and good energy',cats:['pop','party'],bg:'linear-gradient(140deg,#365314,#1a2e05)'},
];
function mixTracks(mix){
  const day=Math.floor(Date.now()/86400000);
  const pool=CATALOG.filter(t=>mix.cats.some(c=>songCats(t).includes(c)));
  return seededShuffle(pool,day*31+mix.name.length*7).slice(0,25);
}
function renderMixes(){
  const grid=$('#mixGrid'); if(!grid)return;
  grid.innerHTML=MIXES.map((m,i)=>{
    const n=mixTracks(m).length;
    return `<div class="ready" style="background:${m.bg}">
      <b>${esc(m.name)}</b><span>${esc(m.desc)}</span>
      <div class="row-btns">
        <button data-mix-play="${i}">Play</button>
        <button class="ghost" data-mix-save="${i}">Save</button>
      </div></div>`;
  }).join('');
}
document.addEventListener('click',e=>{
  const mp=e.target.closest('[data-mix-play]');
  if(mp){const m=MIXES[+mp.dataset.mixPlay];playList(mixTracks(m),0);toast('Playing '+m.name+' mix');return}
  const ms=e.target.closest('[data-mix-save]');
  if(ms){const m=MIXES[+ms.dataset.mixSave];
    playlists.unshift({name:m.name+' Mix',tracks:mixTracks(m)});
    store.set('fw_playlists',playlists);refreshAll();toast('Saved "'+m.name+' Mix" to your playlists');return}
});
/* continue listening */
let resumeSaveAt=0;
function saveResume(){
  const t=currentTrack(); if(!t||(!t.yt&&!t.src))return;
  let cur=0,dur=0;
  if(engine==='yt'&&ytPlayer&&ytReady){cur=ytPlayer.getCurrentTime()||0;dur=ytPlayer.getDuration()||0}
  else{cur=audio.currentTime||0;dur=audio.duration||0}
  if(cur<5)return;
  store.set('fw_resume',{track:{id:t.id,title:t.title,artist:t.artist,art:t.art||'',yt:t.yt,src:t.src&&!t.src.startsWith('blob:')?t.src:undefined,full:!!t.full},
    pos:cur,dur,at:Date.now()});
}
setInterval(()=>{if(isPlaying()&&Date.now()-resumeSaveAt>5000){resumeSaveAt=Date.now();saveResume()}},1000);
addEventListener('pagehide',saveResume);
function renderContinue(){
  const sec=$('#continueSection'); if(!sec)return;
  const r=store.get('fw_resume',null);
  if(!r||!r.track||(!r.track.yt&&!r.track.src)){sec.hidden=true;return}
  const t=r.track, pct=r.dur?Math.min(100,r.pos/r.dur*100):0;
  sec.hidden=false;
  $('#continueCard').innerHTML=`
    <button class="continue-card" id="continueBtn">
      ${t.art?`<img src="${esc(t.art)}" alt="">`:`<span class="noart">${noteSVG}</span>`}
      <span style="min-width:0;flex:1">
        <b>${esc(t.title)}</b>
        <span>${esc(t.artist)} · resume at ${fmt(r.pos)}${r.dur?' of '+fmt(r.dur):''}</span>
        <span class="continue-bar"><i style="width:${pct}%"></i></span>
      </span>
      <span class="continue-play">${playSVG}</span>
    </button>`;
  $('#continueBtn').onclick=()=>{
    playList([{...t,album:'Continue listening'}],0);
    const seek=()=>{
      if(engine==='yt'&&ytPlayer&&ytReady)ytPlayer.seekTo(r.pos,true);
      else if(engine==='audio')audio.currentTime=r.pos;
    };
    setTimeout(seek,900); setTimeout(seek,2200);
    toast('Resuming at '+fmt(r.pos));
  };
}
/* equalizer (uploaded/direct audio only) */
const EQ_BANDS=[60,230,910,3600,14000];
const EQ_PRESETS={
  'Flat':[0,0,0,0,0],
  'Bass Boost':[7,5,1,0,0],
  'Vocal':[-2,0,4,4,1],
  'Chill':[3,2,0,-1,-2],
  'Party':[5,3,0,2,4],
};
let eqCtx=null,eqFilters=[],eqGains=store.get('fw_eq',[0,0,0,0,0]);
crossfadeSec=store.get('fw_crossfade',0);
function initEq(){
  if(eqCtx||(audio!==audioEqEl&&audio!==secondLocal))return;
  try{
    eqCtx=new (window.AudioContext||window.webkitAudioContext)();
    const src=eqCtx.createMediaElementSource(audioEqEl);
    let node=src;
    eqFilters=EQ_BANDS.map((f,i)=>{
      const b=eqCtx.createBiquadFilter();
      b.type=i===0?'lowshelf':i===EQ_BANDS.length-1?'highshelf':'peaking';
      b.frequency.value=f; b.Q.value=1; b.gain.value=eqGains[i]||0;
      node.connect(b); node=b; return b;
    });
    eqCtx.createMediaElementSource(secondLocal).connect(eqFilters[0]);
    node.connect(eqCtx.destination);
  }catch{}
  if(eqCtx&&eqCtx.state==='suspended')eqCtx.resume();
}
function applyEq(){
  eqFilters.forEach((f,i)=>{f.gain.value=eqGains[i]||0});
  store.set('fw_eq',eqGains);
  document.querySelectorAll('[data-eq-band]').forEach((el,i)=>{
    el.value=eqGains[i]; el.style.setProperty('--p',((eqGains[i]+12)/24*100)+'%');
    const out=document.querySelector(`[data-eq-out="${i}"]`);
    if(out)out.textContent=(eqGains[i]>0?'+':'')+eqGains[i]+' dB';
  });
  document.querySelectorAll('[data-eq-preset]').forEach(b=>{
    b.classList.toggle('on',JSON.stringify(EQ_PRESETS[b.dataset.eqPreset])===JSON.stringify(eqGains));
  });
}
function renderEq(){
  $('#eqPresets').innerHTML=Object.keys(EQ_PRESETS).map(n=>
    `<button class="chip" data-eq-preset="${n}">${n}</button>`).join('');
  $('#eqBands').innerHTML=EQ_BANDS.map((f,i)=>`
    <div class="eq-band"><span>${f>=1000?(f/1000)+'k':f} Hz</span>
      <input type="range" min="-12" max="12" step="1" value="${eqGains[i]||0}" data-eq-band="${i}">
      <output data-eq-out="${i}"></output></div>`).join('');
  $('#xfChips').innerHTML=[0,3,6,10].map(n=>
    `<button class="chip ${crossfadeSec===n?'on':''}" data-xf="${n}">${n?n+'s':'Off'}</button>`).join('');
  applyEq();
}
document.addEventListener('click',e=>{
  const pre=e.target.closest('[data-eq-preset]');
  if(pre){eqGains=EQ_PRESETS[pre.dataset.eqPreset].slice();initEq();applyEq();
    toast(pre.dataset.eqPreset+' EQ — applies to your files');return}
  const xf=e.target.closest('[data-xf]');
  if(xf){crossfadeSec=+xf.dataset.xf;if(!crossfadeSec)stopOverlap();store.set('fw_crossfade',crossfadeSec);renderEq();
    toast(crossfadeSec?'Crossfade '+crossfadeSec+'s':'Crossfade off');return}
});
document.addEventListener('input',e=>{
  const band=e.target.closest('[data-eq-band]');
  if(band){eqGains[+band.dataset.eqBand]=+band.value;initEq();applyEq()}
});
$('#eqBtn').onclick=()=>{
  closeNowPlaying();
  $('#queuePanel').classList.remove('show');
  $('#lyricsPanel').classList.remove('show');
  $('#addSongsPanel').classList.remove('show');
  renderEq();
  $('#eqPanel').classList.toggle('show');
};
/* Two decks per source type keep remote media out of the local Web Audio graph. */
const secondLocal=new Audio(), secondPlain=new Audio();
let overlapState=null;
function stopOverlap(){
  if(!overlapState)return;
  clearInterval(overlapState.timer);
  overlapState.outgoing.pause();
  overlapState=null;
  audio.volume=baseVolume;
}
function beginOverlap(outgoing){
  audio.volume=0;
  overlapState={outgoing,remaining:null,timer:setInterval(mixOverlap,50)};
}
function mixOverlap(){
  const state=overlapState;
  if(!state)return;
  const old=state.outgoing;
  if(old.ended||old.paused){stopOverlap();return}
  if(audio.readyState<3||audio.paused)return;
  const left=Math.max(0,old.duration-old.currentTime);
  if(!left){stopOverlap();return}
  if(!state.remaining)state.remaining=left;
  const fade=Math.min(1,left/state.remaining);
  old.volume=baseVolume*fade;
  audio.volume=baseVolume*(1-fade);
}
function checkOverlap(){
  if(!crossfadeSec||shuffle||repeat===2||overlapState||audio.paused||audio.seeking||!countedRequest)return;
  const upcoming=queue[qIndex+1];
  if(!upcoming?.src||upcoming.yt||blockedReasons(upcoming))return;
  const left=audio.duration-audio.currentTime;
  if(left>0&&left<=Math.min(crossfadeSec*audio.playbackRate,audio.duration/2)){
    qIndex++;
    startCurrent(true);
  }
}

/* ---------- spotify-style home: chips, quick grid, albums you like ---------- */
let homeCat='all';
function renderHomeChips(){
  const chips=[['all','All'],...GENRES,['wrapped','Wrapped']];
  $('#homeChips').innerHTML=chips.map(([g,n])=>
    `<button class="${homeCat===g?'on':''}" data-home-cat="${g}">${esc(n.replace(' Heat','').replace(' Energy',''))}</button>`).join('');
}
function renderQuick(){
  const items=[
    {name:'Clean Rotation',art:rotation[0]&&rotation[0].art,action:'rotation'},
    {name:'Liked Songs',liked:true,action:'liked'},
    ...playlists.slice(0,6).map((pl,i)=>({name:pl.name,art:pl.tracks[0]&&pl.tracks[0].art,action:'playlist',i})),
    {name:'Late Night Drive',mix:true,action:'mix',i:0},
    {name:'Gym Mix',mix:true,action:'mix',i:1},
  ].slice(0,8);
  $('#quickGrid').innerHTML=items.map(it=>`
    <button class="quick" data-quick="${it.action}" data-quick-i="${it.i??''}">
      ${it.liked?`<span class="qart liked"><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.7-10-9C.4 8.9 2.3 5 5.8 5c2 0 3.4 1.1 4.2 2.4h4C14.8 6.1 16.2 5 18.2 5c3.5 0 5.4 3.9 3.8 7-2.5 4.3-10 9-10 9z" transform="scale(.92) translate(1,0)"/></svg></span>`
        :it.art?`<img src="${esc(it.art)}" alt="" loading="lazy">`
        :`<span class="qart mix">${noteSVG}</span>`}
      <b>${esc(it.name)}</b>
    </button>`).join('');
}
function renderAlbumsLike(){
  const shelf=$('#albumsLikeShelf'); if(!shelf)return;
  const counts={};
  (liked.length?liked:rotation).forEach(t=>{
    const a=t.artist.split(/ ft\.? | & |, /)[0].trim();
    counts[a]=(counts[a]||0)+1;
  });
  const artists=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([a])=>a);
  const cards=artists.map(a=>{
    const tracks=CATALOG.filter(t=>t.artist.toLowerCase().includes(a.toLowerCase()));
    const art=tracks[0]&&tracks[0].art;
    return {artist:a,tracks,art};
  }).filter(c=>c.tracks.length);
  shelf.innerHTML=cards.map((c,i)=>`
    <button class="card" data-artist-card="${i}">
      <span class="art">${c.art?`<img src="${esc(c.art)}" alt="" loading="lazy">`:''}<span class="fab">${playSVG}</span></span>
      <span class="artist-line">${c.art?`<img class="artist-pfp" src="${esc(c.art)}" alt="">`:''}<b>${esc(c.artist)}</b></span><span class="artist">Featuring songs you like</span>
    </button>`).join('');
  shelf._cards=cards;
}
document.addEventListener('click',e=>{
  const ls=e.target.closest('[data-lyric-shift]');
  if(ls&&currentTrack()){
    const offs=store.get('fw_lyric_offsets',{});
    const id=currentTrack().id;
    offs[id]=Math.round(((offs[id]||0)+parseFloat(ls.dataset.lyricShift))*10)/10;
    store.set('fw_lyric_offsets',offs);
    toast('Lyrics shifted '+(offs[id]>0?'+':'')+offs[id]+'s for this song');
    return;
  }
  const chip=e.target.closest('[data-home-cat]');
  if(chip){
    const g=chip.dataset.homeCat;
    if(g==='wrapped'){showView('wrapped');return}
    homeCat=g; renderHomeChips();
    const sec=$('#catSection');
    if(g==='all'){sec.hidden=true;return}
    const name=(GENRES.find(x=>x[0]===g)||[])[1]||g;
    const tracks=genreTracks(g);
    $('#catTitle').textContent=name;
    $('#catSub').textContent='Full songs, free';
    sec.hidden=false;
    renderRows($('#catRows'),tracks.slice(0,30),'cat-'+g,'');
    $('#catPlay').onclick=()=>playList(tracks,0);
    sec.scrollIntoView({behavior:'smooth',block:'start'});
    return;
  }
  const q=e.target.closest('[data-quick]');
  if(q){
    const a=q.dataset.quick,i=+q.dataset.quickI;
    if(a==='rotation')playList(rotation,0);
    else if(a==='liked')showView('liked');
    else if(a==='playlist')openPlaylist(i);
    else if(a==='mix'){playList(mixTracks(MIXES[i]),0);toast('Playing '+MIXES[i].name)}
    return;
  }
  const ac=e.target.closest('[data-artist-card]');
  if(ac&&!e.target.closest('[data-follow]')){
    const c=$('#albumsLikeShelf')._cards[+ac.dataset.artistCard];
    if(c){
      if(e.target.closest('.fab')){playList(c.tracks,0);toast('Playing '+c.artist)}
      else if(typeof openArtist==='function')openArtist(c.artist);
      else{playList(c.tracks,0);toast('Playing '+c.artist)}
    }
    return;
  }
});
$('#avatarBtn').onclick=()=>showView('wrapped');

/* ---------- customize studio (Arch Spotify) ---------- */
const ACCENTS=[['Lime','#c6f23a'],['Green','#1ed760'],['Sky','#5b8cff'],['Pink','#ff5c8a'],['Orange','#ff8a3d'],['Purple','#a06bff'],['Red','#ff4d4d'],['White','#ffffff']];
const DISCOVERY_SECTIONS=[['heroSection','Featured track'],['arrivalSection','New arrivals'],['discSection','Spin something'],['quickGrid','Quick picks'],['daylistSection','Daylist'],['topPicksSection','Top picks']];
const HOME_SECTIONS=[...DISCOVERY_SECTIONS,['continueSection','Continue listening'],['recentSection','Your recent rotation'],['albumsLikeSection','Albums featuring songs you like'],['homePlaylistsSection','Your playlists'],['madeForYouSection','Made for you'],['smartMixesSection','Smart mixes'],['publishedSection','Published for you'],['genreShelves','Category shelves'],['cleanRotationSection','Clean Rotation']];
const CZ_DEFAULTS={layout:'full',covers:'normal',wallpaper:'auto',blur:52,accent:'#c6f23a',theme:'frosted',font:'inter',fontScope:'headings',radius:16,density:'comfortable',playerStyle:'classic',npStyle:'vinyl',anim:'on',hidden:[],sectionOrder:HOME_SECTIONS.map(([id])=>id),islamic:false,islamicMode:'warn'};
let prefs=Object.assign({},CZ_DEFAULTS,store.get('fw_prefs',{}));
const THEME_ACCENT={dark:'#c6f23a',light:'#65a30d',retro:'#c2410c',frosted:'#d5e5ff'};
const THEME_BAR={dark:'#0a0a0b',light:'#f7f7f5',retro:'#f3ead8',frosted:'#101726'};
const CZ_FONTS={inter:"Inter,system-ui,-apple-system,'Segoe UI',Roboto,sans-serif",mono:"'Space Mono',ui-monospace,monospace",pixel:"'VT323','Space Mono',monospace",serif:"Georgia,'Times New Roman',serif"};
const RICE_PRESETS=[
 ['classic','Freewave Classic','Dark + lime',{theme:'dark',accent:'#c6f23a',font:'inter',fontScope:'headings',radius:16,density:'comfortable',playerStyle:'classic',npStyle:'vinyl',anim:'on'}],
 ['vinyl-retro','Vinyl Retro','Cream + pixel',{theme:'retro',accent:'#c2410c',font:'pixel',fontScope:'headings',radius:10,density:'comfortable',playerStyle:'vinyl',npStyle:'vinyl',anim:'on'}],
 ['clean-light','Clean Light','White + serif',{theme:'light',accent:'#65a30d',font:'serif',fontScope:'headings',radius:20,density:'cozy',playerStyle:'glass',npStyle:'art',anim:'on'}],
 ['midnight-glass','Midnight Glass','Blur + glow',{theme:'dark',accent:'#5b8cff',font:'inter',fontScope:'headings',radius:28,density:'comfortable',playerStyle:'glass',npStyle:'glass',anim:'on'}],
['frosted-glass','Frosted Glass','Liquid blur',{theme:'frosted',accent:'#7ef0c1',font:'inter',fontScope:'headings',radius:24,density:'comfortable',playerStyle:'glass',npStyle:'glass',anim:'on'}],
 ['phonk-purple','Phonk Purple','Sharp + mono',{theme:'dark',accent:'#a06bff',font:'mono',fontScope:'all',radius:0,density:'compact',playerStyle:'classic',npStyle:'art',anim:'reduced'}],
];
function czSectionOrder(){
  const ids=HOME_SECTIONS.map(([id])=>id);
  const order=(Array.isArray(prefs.sectionOrder)?prefs.sectionOrder:[]).filter(id=>ids.includes(id));
  order.unshift(...DISCOVERY_SECTIONS.map(([id])=>id).filter(id=>!order.includes(id)));
  ids.forEach(id=>{if(!order.includes(id))order.push(id)});
  return order;
}
function applyHomeLayout(){
  const pane=document.querySelector('[data-pane="home"]'); if(!pane)return;
  pane.classList.add('cz-home');
  const kids=[...pane.children];
  kids.forEach((el,i)=>{el.style.order=i*10});
  /* reorder only among the slots the sections already occupy: default order = untouched layout */
  const slots=HOME_SECTIONS.map(([id])=>document.getElementById(id)).filter(Boolean)
    .map(el=>kids.indexOf(el)*10).sort((x,y)=>x-y);
  czSectionOrder().forEach((id,i)=>{const el=document.getElementById(id); if(el)el.style.order=slots[i]});
  HOME_SECTIONS.forEach(([id])=>{const el=document.getElementById(id);
    if(el)el.style.display=prefs.hidden.includes(id)?'none':''});
}
function applyPrefs(save){
  const theme=['dark','light','retro','frosted'].includes(prefs.theme)?prefs.theme:'dark';
  document.documentElement.dataset.theme=theme;
  const accent=prefs.accent==='#c6f23a'?THEME_ACCENT[theme]:prefs.accent;
  document.documentElement.style.setProperty('--lime',accent);
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.setAttribute('content',THEME_BAR[theme]);
  /* fonts: retro keeps its pixel headings unless the user picked a font */
  let head=CZ_FONTS[prefs.font]||CZ_FONTS.inter;
  if(prefs.font==='inter'&&theme==='retro')head=CZ_FONTS.pixel;
  const root=document.documentElement.style;
  root.setProperty('--font-head',head);
  root.setProperty('--font-body',prefs.fontScope==='all'?(CZ_FONTS[prefs.font]||CZ_FONTS.inter):CZ_FONTS.inter);
  root.setProperty('--radius',(Number.isFinite(+prefs.radius)?+prefs.radius:16)+'px');
  document.body.classList.toggle('compact',prefs.density==='compact');
  document.body.classList.toggle('cozy',prefs.density==='cozy');
  document.body.dataset.player=prefs.playerStyle||'classic';
  document.body.dataset.np=prefs.npStyle||'vinyl';
  document.body.dataset.animMode=prefs.anim||'on';
  appearance.apply(prefs);
  applyHomeLayout();
  if(save)store.set('fw_prefs',prefs);
}
/* ---------- views ---------- */
function showView(v){
  $('#pageName').textContent=({home:'Home',search:'Search',library:'Library',wrapped:'Wrapped',liked:'Liked Songs',playlist:'Playlist'})[v]||'Freewave';
  $$('[data-pane]').forEach(p=>p.hidden=p.dataset.pane!==v);
  $$('#sideNav button,#mobileNav button').forEach(b=>b.classList.toggle('on',b.dataset.view===v));
  $('#mainScroll').scrollTop=0;
  if(v==='search')setTimeout(()=>$('#searchInput').focus(),60);
  if(v==='wrapped')renderWrapped();
}
document.addEventListener('click',e=>{
  const nav=e.target.closest('[data-view]'); if(nav){showView(nav.dataset.view);return}
  if(e.target.closest('[data-upload]')){$('#fileInput').click();return}
  const like=e.target.closest('[data-like]');
  if(like){e.stopPropagation();const [l,i]=like.dataset.like.split(':');toggleLike(LISTS[l][+i]);return}
  const add=e.target.closest('[data-add]');
  if(add){e.stopPropagation();const [l,i]=add.dataset.add.split(':');openAddMenu(add,LISTS[l][+i]);return}
  const row=e.target.closest('[data-row]');
  if(row){const [l,i]=row.dataset.row.split(':');playList(LISTS[l],+i);return}
  const pp=e.target.closest('[data-play-playlist]');
  if(pp){const p=playlists[+pp.dataset.playPlaylist];if(p.tracks.length)playList(p.tracks,0);else toast('Playlist is empty');return}
  const op=e.target.closest('[data-open-playlist]');
  if(op){openPlaylist(+op.dataset.openPlaylist);return}
  const cp=e.target.closest('[data-close-panel]');
  if(cp){cp.closest('.panel').classList.remove('show');return}
  const qm=e.target.closest('[data-queue-move]');
  if(qm){e.stopPropagation();const [i,d]=qm.dataset.queueMove.split(':').map(Number);
    const j=i+d; if(j<=qIndex||j>=queue.length)return;
    [queue[i],queue[j]]=[queue[j],queue[i]]; renderQueue(); return}
  const qx=e.target.closest('[data-queue-remove]');
  if(qx){e.stopPropagation();const i=+qx.dataset.queueRemove;
    queue.splice(i,1); if(i<qIndex)qIndex--; renderQueue(); return}
  const qr=e.target.closest('[data-queue-jump]');
  if(qr){qIndex=+qr.dataset.queueJump;startCurrent();renderQueue();return}
  const rm=e.target.closest('[data-remove-from-playlist]');
  if(rm){e.stopPropagation();const [pi,ti]=rm.dataset.removeFromPlaylist.split(':').map(Number);
    playlists[pi].tracks.splice(ti,1);store.set('fw_playlists',playlists);refreshAll();openPlaylist(pi);
    toast('Removed from playlist');return}
  if(!e.target.closest('.menu'))closeMenu();
});
function toggleLike(t){
  if(isLiked(t.id)){liked=liked.filter(x=>x.id!==t.id);toast('Removed from Liked Songs')}
  else{liked.unshift({...t,src:t.full?t.src:t.src});toast('Added to Liked Songs')}
  store.set('fw_liked',liked); refreshAll();
}
/* add-to-playlist menu */
let menuEl=null;
function closeMenu(){if(menuEl){menuEl.remove();menuEl=null}}
function openAddMenu(anchor,track){
  closeMenu();
  menuEl=document.createElement('div');menuEl.className='menu';
  menuEl.innerHTML='<h5>'+esc(track.title)+'</h5>'
    +'<button data-mp="next">Play next</button>'
    +'<button data-mp="queue">Add to queue</button>'
    +'<button data-mp="like">'+(isLiked(track.id)?'Remove from Liked Songs':'Add to Liked Songs')+'</button>'
    +'<h5>Add to playlist</h5>'+playlists.map((p,i)=>`<button data-mp="${i}">${esc(p.name)}</button>`).join('')
    +'<button data-mp="new">+ New playlist</button>';
  document.body.appendChild(menuEl);
  const r=anchor.getBoundingClientRect();
  menuEl.style.top=Math.min(innerHeight-menuEl.offsetHeight-14,r.bottom+6)+'px';
  menuEl.style.left=Math.max(10,Math.min(innerWidth-menuEl.offsetWidth-12,r.right-menuEl.offsetWidth))+'px';
  menuEl.onclick=e=>{
    const b=e.target.closest('[data-mp]');if(!b)return;
    if(b.dataset.mp==='next'){
      if(!queue.length||qIndex<0){queue=[track];qIndex=0;startCurrent()}
      else queue.splice(qIndex+1,0,track);
      closeMenu();renderQueue();toast('Playing next: '+track.title);return;
    }
    if(b.dataset.mp==='queue'){
      if(!queue.length){queue=[track];qIndex=0;startCurrent()}
      else queue.push(track);
      closeMenu();renderQueue();toast('Added to queue');return;
    }
    if(b.dataset.mp==='like'){closeMenu();toggleLike(track);return}
    if(b.dataset.mp==='new'){
      const name=prompt('Playlist name','My playlist'); if(!name){closeMenu();return}
      playlists.unshift({name,tracks:[track]});
    }else{
      const p=playlists[+b.dataset.mp];
      if(p.tracks.some(x=>x.id===track.id)){toast('Already in '+p.name);closeMenu();return}
      p.tracks.push(track);
    }
    store.set('fw_playlists',playlists);closeMenu();refreshAll();toast('Added to playlist');
  };
}
$('#newPlaylistBtn').onclick=()=>{showView('library');setTimeout(()=>$('#newPlaylistInput').focus(),60)};
function createPlaylist(name){
  name=(name||'').trim(); if(!name){toast('Give the playlist a name first');return null}
  playlists.unshift({name,tracks:[]});store.set('fw_playlists',playlists);refreshAll();
  toast('Playlist "'+name+'" created'); return 0;
}
$('#createPlaylistBtn').onclick=()=>{
  const i=createPlaylist($('#newPlaylistInput').value);
  if(i!==null){$('#newPlaylistInput').value='';openPlaylist(i)}
};
$('#newPlaylistInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('#createPlaylistBtn').click()});
$('#playLiked').onclick=()=>liked.length?playList(liked,0):toast('Like a song first');

/* ---------- upload ---------- */
function addFiles(files){
  const audioFiles=[...files].filter(f=>f.type.startsWith('audio/')||/\.(mp3|m4a|wav|ogg|flac)$/i.test(f.name));
  if(!audioFiles.length){toast('Those were not audio files');return}
  audioFiles.forEach(f=>{
    const name=f.name.replace(/\.[^.]+$/,'').replace(/[_-]+/g,' ').trim();
    const track={id:'up'+Date.now()+Math.random().toString(36).slice(2,7),title:name,artist:'Your file',album:'',art:'',src:URL.createObjectURL(f),full:true};
    uploads.unshift(track);
    if(window.FreewaveFilter)FreewaveFilter.analyzeFile(f).then(r=>{
      track.categories=r.categories; track.bpm=r.bpm;
      const labels=r.categories.map(c=>(FreewaveFilter.CATEGORIES[c]||{}).label||c).join(', ');
      toast('"'+name+'" · '+r.bpm+' BPM · '+labels);
    }).catch(()=>{});
  });
  refreshAll();showView('library');
  toast(audioFiles.length+' song'+(audioFiles.length>1?'s':'')+' added — full-length, free');
}
$('#fileInput').onchange=e=>{addFiles(e.target.files);e.target.value=''};
let dragN=0;
addEventListener('dragenter',e=>{e.preventDefault();dragN++;$('#dropZone').classList.add('show')});
addEventListener('dragleave',()=>{if(--dragN<=0){dragN=0;$('#dropZone').classList.remove('show')}});
addEventListener('dragover',e=>e.preventDefault());
addEventListener('drop',e=>{e.preventDefault();dragN=0;$('#dropZone').classList.remove('show');addFiles(e.dataTransfer.files)});

/* ---------- search ---------- */
let searchSeq=0,debounce=null;
async function audiusSearch(q){
  const r=await fetch('https://api.audius.co/v1/tracks/search?query='+encodeURIComponent(q)+'&app_name=FREEWAVE');
  if(!r.ok)return[];
  const j=await r.json();
  return (j.data||[]).slice(0,12).map(t=>({id:'au'+t.id,title:t.title,artist:t.user?t.user.name:'Audius',
    album:'Audius · full song',art:t.artwork?(t.artwork['480x480']||t.artwork['150x150']||''):'',
    src:'https://api.audius.co/v1/tracks/'+t.id+'/stream?app_name=FREEWAVE',full:true}));
}
async function runSearch(q){
  const seq=++searchSeq;
  showView('search');
  $('#searchTitle').textContent=q?('Results for “'+q+'”'):'Search';
  $('#searchSub').textContent='Searching…';
  $('#searchRows').innerHTML='<div class="skel" style="aspect-ratio:auto;height:74px;margin-bottom:8px"></div>'.repeat(4);
  let tracks=[],tags=[];
  if(window.FreewaveSearch){
    FreewaveSearch.addArtists(CATALOG);
    const out=await FreewaveSearch.search(q,{
      library:CATALOG,
      fetchRemote:async text=>{
        const [au,prev]=await Promise.all([
          audiusSearch(text).catch(()=>[]),
          itunes(text,20).catch(()=>[]),
        ]);
        return [...au,...prev];
      },
    });
    tracks=out.results; tags=out.tags;
  }else{
    const ql=q.toLowerCase();
    tracks=CATALOG.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(ql));
  }
  if(seq!==searchSeq)return;
  const tagBox=$('#searchTags');
  if(tagBox&&window.FreewaveSearch){
    FreewaveSearch.renderTags(tagBox,tags,type=>{
      const parsed=FreewaveSearch.parseQuery(q);
      const next=type==='artist'?parsed.title:(parsed.artist?('by '+parsed.artist):'');
      if(next){$('#searchInput').value=next;const _m=$('#searchInputMobile');if(_m)_m.value=next;runSearch(next)}
    });
    tagBox.querySelectorAll('.chip').forEach(c=>c.classList.add('on'));
  }
  $('#searchSub').textContent=tracks.length
    ?'Full songs first · unlimited skips'
    :'No songs found. Try another name, or paste a YouTube link in Library.';
  renderRows($('#searchRows'),tracks,'search','<div class="empty"><b>No results</b><p>Try a different spelling.</p></div>');
}
$('#searchInput').addEventListener('input',e=>{
  clearTimeout(debounce);const q=e.target.value.trim();
  if(q.length<2)return;
  debounce=setTimeout(()=>runSearch(q),380);
});
const _sm=$('#searchInputMobile');
if(_sm)_sm.addEventListener('input',e=>{
  $('#searchInput').value=e.target.value;
  $('#searchInput').dispatchEvent(new Event('input'));
});
$('#searchInput').addEventListener('focus',()=>{if($('[data-pane="search"]').hidden)showView('search')});
$('#trendChips').addEventListener('click',e=>{
  const b=e.target.closest('[data-q]');if(!b)return;
  $('#searchInput').value=b.dataset.q;const _m=$('#searchInputMobile');if(_m)_m.value=b.dataset.q;runSearch(b.dataset.q);
});
/* paste-a-link: any YouTube song, full-length, no key needed */
function ytIdFrom(url){
  const m=String(url).match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m?m[1]:null;
}
async function addYouTubeLink(){
  const input=$('#ytLinkInput'),id=ytIdFrom(input.value.trim());
  if(!id){toast('Paste a YouTube song link first');return}
  let title='YouTube song',artist='Official video';
  try{
    const r=await fetch('https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v='+id+'&format=json');
    if(r.ok){const j=await r.json();title=j.title||title;artist=(j.author_name||artist).replace(/VEVO$/,'')}
  }catch{}
  const track={id:'yt'+id,yt:id,title,artist,album:'Added by link',full:true,
    art:'https://i.ytimg.com/vi/'+id+'/hqdefault.jpg'};
  uploads.unshift(track);input.value='';refreshAll();
  toast('Added — full song, press play');
  playList(uploads,0);
}
$('#ytLinkBtn').onclick=addYouTubeLink;
$('#ytLinkInput').addEventListener('keydown',e=>{if(e.key==='Enter')addYouTubeLink()});

$('#pinBtn').onclick=async()=>{
  if(vaultMode==='pin'){
    const pin=prompt('Enter your current PIN to remove the lock');
    if(!pin)return;
    try{
      const rec=JSON.parse(localStorage.getItem('fw_vault_v1'));
      await decryptVault(await pinKey(pin,vaultSalt),rec);
    }catch{toast('Wrong PIN');return}
    vaultMode='device'; vaultSalt=null; vaultKey=await deviceKey();
    await encryptVault(); vaultStatusUI(); toast('PIN lock removed — data still encrypted on this phone');
  }else{
    const pin=prompt('Choose a PIN (at least 4 digits). You will need it every time you open FREEWAVE. If you forget it, your data cannot be recovered.');
    if(!pin)return;
    if(pin.length<4){toast('PIN too short');return}
    if(prompt('Type the PIN again to confirm')!==pin){toast('PINs did not match');return}
    vaultSalt=crypto.getRandomValues(new Uint8Array(16));
    vaultKey=await pinKey(pin,vaultSalt); vaultMode='pin';
    await encryptVault(); vaultStatusUI(); toast('PIN lock on — your data is encrypted with your PIN');
  }
};
initVault().catch(()=>{});

/* ---------- seed: instant full-song catalog ---------- */

refreshAll();
if(location.hash==='#play')setTimeout(()=>playList(rotation,0),600);