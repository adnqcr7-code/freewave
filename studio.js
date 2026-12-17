(() => {
  const modal = $('#mixStudio');
  const genres = new Map([...GENRES, ['rock', 'Rock']]);
  const chosen = new Set(['pop', 'electronic']);
  let tracks = [];

  for (const [id, name] of genres) {
    const button = document.createElement('button');
    button.textContent = name;
    button.setAttribute('aria-pressed', chosen.has(id));
    button.onclick = () => {
      if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
      button.setAttribute('aria-pressed', chosen.has(id));
      buildMix();
    };
    $('#mixGenres').append(button);
  }

  // Interleave shuffled pools so smaller genres get equal turns.
  function buildMix() {
    const pools = [...chosen].map(id => {
      const pool = id === 'rock' ? halalOnly(CATALOG).filter(t => t.tag === id) : genreTracks(id);
      return seededShuffle(pool, Math.floor(Math.random() * 1000000));
    });
    const seen = new Set();
    tracks = [];
    while (tracks.length < 20 && pools.some(pool => pool.length)) {
      for (const pool of pools) {
        while (pool.length && seen.has(pool[pool.length-1].id)) pool.pop();
        if (!pool.length) continue;
        const track = pool.pop();
        tracks.push(track);
        seen.add(track.id);
        if (tracks.length === 20) break;
      }
    }
    $('#mixCount').textContent = tracks.length ? tracks.length + ' tracks' : 'Choose a sound';
    $('#mixList').innerHTML = tracks.map(t =>
      `<li><b>${esc(t.title)}</b> · ${esc(t.artist)}</li>`).join('');
    $('#mixList').scrollTop = 0;
    for (const id of ['mixPlay','mixSave','remix']) $('#'+id).disabled = !tracks.length;
  }

  $('#mixOpen').onclick = () => { buildMix(); modal.showModal(); };
  $('#remix').onclick = buildMix;
  $('#mixPlay').onclick = () => { modal.close(); playList(tracks, 0); };
  $('#mixSave').onclick = () => {
    modal.close();
    const name = [...chosen].map(id => genres.get(id)).join(' + ');
    playlists.unshift({name, tracks: tracks.slice()});
    store.set('fw_playlists', playlists);
    refreshAll();
    openPlaylist(0);
    toast('Mix saved to your library');
  };

  $('#artSwitch').onclick = e => {
    const vinyl = document.body.dataset.np === 'vinyl';
    czSet('npStyle', vinyl ? 'art' : 'vinyl');
    e.currentTarget.textContent = vinyl ? 'Vinyl' : 'Cover';
  };
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $('#shortcut').textContent = '⌘ K';
  document.addEventListener('keydown', e => {
    if (modal.open) {
      e.stopPropagation();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !document.querySelector('.panel.show')) {
      e.preventDefault();
      closeNowPlaying();
      showView('search');
      const field = matchMedia('(max-width:760px)').matches ? $('#searchInputMobile') : $('#searchInput');
      field.focus();
      field.select();
    }
  }, true);
})();
