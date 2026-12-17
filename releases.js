(() => {
  const key = t => (t.artist+' '+t.title).toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  async function refreshReleases() {
    if (!navigator.onLine || document.hidden || navigator.connection?.saveData) return;
    try {
      const response = await fetch('/api/releases', {signal:AbortSignal.timeout(7000)});
      if (!response.ok) return;
      const {tracks} = await response.json();
      if (!Array.isArray(tracks)) return;
      const ids = new Set(CATALOG.map(t=>t.yt));
      const names = new Set(CATALOG.map(key));
      const fresh = [];
      for (const t of tracks.slice(0,40)) {
        if (!t || !/^[\w-]{11}$/.test(t.yt) || typeof t.artist!=='string' || typeof t.title!=='string'
            || !t.title || !t.artist || ids.has(t.yt) || names.has(key(t))) continue;
        ids.add(t.yt);
        names.add(key(t));
        fresh.push({id:'yt'+t.yt,yt:t.yt,title:t.title,artist:t.artist,tag:t.tag,
          art:'https://i.ytimg.com/vi/'+t.yt+'/hqdefault.jpg',album:'Official video',full:true});
      }
      if (!fresh.length) return;
      CATALOG.push(...fresh);
      NEW_TRACKS.unshift(...fresh);
      renderBrowse();
      renderCards($('#newTracks'),halalOnly(NEW_TRACKS).slice(0,9),'arrivals');
      renderShelves();
      FreewaveSearch.addArtists(fresh);
      $('#releaseStatus').hidden=false;
      $('#releaseStatus').textContent='New arrivals include updates from artist channels.';
    } catch { /* Local catalog stays usable offline and on static hosts. */ }
  }
  window.addEventListener('online',refreshReleases);
  setTimeout(refreshReleases,1700);
  setInterval(refreshReleases,6*60*60*1000);
})();
