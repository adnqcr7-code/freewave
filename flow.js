// Discovery uses the existing on-device library. Swipes only affect this session.
(() => {
  const open = $('#flowOpen');
  if (!open) return;
  const panel = document.createElement('dialog');
  panel.id = 'flow';
  panel.setAttribute('aria-label', 'Freewave Flow');
  panel.innerHTML = `
    <header><h2>Freewave Flow</h2><button aria-label="Close Flow" id="flowClose">✕</button></header>
    <div class="flow-tabs">
      <button data-flow="feed">For you</button>
      <button data-flow="mix">Daily mix</button>
      <button data-flow="deep">Deep cuts</button>
    </div>
    <div id="flowCard">
      <div id="flowMedia"></div>
      <div class="flow-meta" aria-live="polite">
        <span id="flowWhy"></span>
        <h3 id="flowTitle"></h3><p id="flowArtist"></p>
      </div>
    </div>
    <div class="flow-buttons">
      <button id="flowPrev" aria-label="Previous suggestion">←</button>
      <button id="flowLike"></button>
      <button id="flowNext" aria-label="Next suggestion">→</button>
    </div>
    <button id="flowPlay"></button>
    <p id="flowHint" role="status"></p>`;
  document.body.append(panel);
  let mode, deck, position, previewing = false;
  const passed = new Set();
  const current = () => deck[position];
  const artistKey = t => t.artist.toLowerCase().split(/ feat\.| ft\.| & |, /)[0];
  const day = () => {
    const d = new Date();
    return d.getFullYear()*10000 + (d.getMonth()+1)*100 + d.getDate();
  };

  function recommend(limit, exclude = new Set()) {
    const tracks = CATALOG.filter(t => t.yt && !blockedReasons(t));
    const hearts = new Set(liked.map(t => t.id));
    const artists = new Map(), categories = new Map();
    const add = (map,key,value) => map.set(key,(map.get(key)||0) + value);
    for (const track of tracks) {
      const stats = wrapped.tracks[track.id];
      // Older histories only include listening time.
      const average = stats ? stats.secs / Math.max(stats.plays,1) : 0;
      const listen = stats ? (average < 15 ? -0.5 : Math.min(3,stats.secs/100)) : 0;
      const weight = -Math.min(3,stats?.skips || 0) + (hearts.has(track.id) ? 5 : 0) + listen - (passed.has(track.id) ? 2 : 0);
      if (!weight) continue;
      add(artists,artistKey(track),weight);
      for (const genre of songCats(track)) add(categories,genre,weight);
    }
    const pool = seededShuffle(tracks, mode === 'feed' ? Math.floor(Math.random()*1e8) : day());
    const scored = pool.filter(t => !exclude.has(t.id)).map((t,i) => {
      const artist = artists.get(artistKey(t)) || 0;
      const genre = Math.max(0,...songCats(t).map(c => categories.get(c) || 0));
      const known = hearts.has(t.id) || !!wrapped.tracks[t.id];
      const preference = Math.tanh(artist/6)*3 + Math.tanh(genre/10)*2;
      const familiarity = mode === 'mix' ? (hearts.has(t.id) ? 2 : 0) : (known ? (mode==='deep' ? -10 : -3) : 0);
      const score = preference + familiarity - Math.min(4,wrapped.tracks[t.id]?.skips || 0) + (i / pool.length)*4 - (passed.has(t.id) ? 10 : 0);
      const why = hearts.has(t.id) ? 'From your likes' : artist>0 ? 'An artist in your rotation' :
        genre>0 ? 'A sound you come back to' : known ? 'From your history' : 'New to your rotation';
      return {track:t,score,why};
    }).sort((a,b) => b.score-a.score);
    const picks = [], seen = new Set();
    for (const item of scored) {
      const key = artistKey(item.track);
      if (seen.has(key)) continue;
      seen.add(key);
      picks.push(item);
      if (picks.length===limit) break;
    }
    return picks;
  }

  function refreshHeart() {
    const saved = isLiked(current().track.id);
    $('#flowLike').setAttribute('aria-pressed',String(saved));
    $('#flowLike').innerHTML = heartSVG + (saved ? 'Liked' : 'Like song');
  }
  function preview() {
    const t = current().track;
    previewing = true;
    if (currentTrack()) pauseCurrent();
    const media = $('#flowMedia');
    media.replaceChildren();
    const frame = document.createElement('iframe');
    frame.title = t.title + ' preview';
    frame.allow = 'autoplay; encrypted-media; picture-in-picture';
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(t.yt) +
      '?playsinline=1&autoplay=1&start=20&end=50&rel=0';
    media.append(frame);
    $('#flowHint').textContent = 'Swipe for another preview. Use the player if autoplay is off.';
  }
  function stopClip() {
    $('#flowMedia').replaceChildren();
  }
  function render() {
    stopClip();
    const {track:t,why} = current();
    $('#flowTitle').textContent = t.title;
    $('#flowArtist').textContent = t.artist;
    $('#flowWhy').textContent = mode === 'feed' ? why : (position+1)+' / '+deck.length+' · '+why;
    $('#flowPrev').disabled = !position;
    $('#flowNext').disabled = mode !== 'feed' && position === deck.length-1;
    $('#flowPlay').innerHTML = playSVG + (mode === 'feed' ? 'Play full song' : 'Play mix from here');
    $('#flowHint').textContent = 'Swipe or use the arrows to explore.';
    refreshHeart();
    if (previewing) return preview();
    const button = document.createElement('button');
    button.id = 'flowPreview';
    button.innerHTML = `<img src="${esc(t.art || 'assets/moonlight.webp')}" alt=""><span>${playSVG} 30s preview</span>`;
    button.onclick = preview;
    $('#flowMedia').append(button);
  }
  function select(nextMode) {
    mode = nextMode;
    previewing = false;
    deck = recommend(mode === 'feed' ? 1 : 20);
    if (!deck.length) { panel.close(); toast('No songs available with the current filters.'); return; }
    position = 0;
    for (const button of panel.querySelectorAll('[data-flow]'))
      button.setAttribute('aria-pressed',String(mode===button.dataset.flow));
    render();
  }
  function move(direction) {
    if (direction < 0 && !position) return;
    if (direction > 0 && position===deck.length-1) {
      if (mode !== 'feed') return;
      if (!isLiked(current().track.id)) passed.add(current().track.id);
      let picks = recommend(1,new Set(deck.map(item => item.track.id)));
      if (!picks.length) picks = recommend(1);
      if (!picks.length) return;
      deck.push(picks[0]);
      if (deck.length>60) { deck.shift(); position--; }
    }
    position += direction;
    render();
  }
  open.onclick = async () => {
    if (islamicOn()) await loadIslamic();
    if (panel.open) return;
    panel.showModal();
    select('feed');
  };
  for (const button of panel.querySelectorAll('[data-flow]'))
    button.onclick = () => select(button.dataset.flow);
  $('#flowClose').onclick = () => panel.close();
  panel.onclose = () => { stopClip(); previewing=false; };
  $('#flowPrev').onclick = () => move(-1);
  $('#flowNext').onclick = () => move(1);
  $('#flowLike').onclick = () => {
    const track = current().track;
    passed.delete(track.id);
    toggleLike(track);
    updatePlayerLike();
    refreshHeart();
  };
  $('#flowPlay').onclick = () => {
    const list = mode === 'feed' ? [current().track] : deck.map(item => item.track);
    stopClip();
    panel.close();
    playList(list,mode === 'feed' ? 0 : position);
  };
  panel.onkeydown = e => {
    e.stopPropagation();
    if (e.key==='ArrowRight') move(1);
    if (e.key==='ArrowLeft') move(-1);
  };
  let start;
  panel.ontouchstart = e => { start=e.touches[0]; };
  panel.ontouchend = e => {
    if (!start) return;
    const end=e.changedTouches[0], dx=end.clientX-start.clientX;
    if (Math.abs(dx)>Math.max(48,Math.abs(end.clientY-start.clientY))) {
      e.preventDefault();
      move(dx<0 ? 1 : -1);
    }
    start=null;
  };
})();
