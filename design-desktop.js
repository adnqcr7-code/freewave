/* FREEWAVE desktop dashboard — right rail (>=1100px only, CSS-gated).
   Top artists / Recommended / Now Playing card, from on-device data only.
   Uses existing globals: CATALOG, liked, followed, wrapped, currentTrack,
   playList, similarSongs, openArtist (optional), esc. No new tracking. */
(function () {
  'use strict';
  var rail = document.getElementById('rightRail');
  if (!rail || typeof CATALOG === 'undefined') return;

  var escHtml = (typeof esc === 'function') ? esc : function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var mainArtist = function (a) { return String(a || '').split(/\s+(?:feat\.?|ft\.?|x)\s+|\s*,\s*|\s*&\s*/i)[0].trim(); };

  /* ---------- data ---------- */
  function topArtists() {
    var score = {}, art = {}, plays = {};
    try {
      Object.keys(wrapped.artists || {}).forEach(function (name) {
        var a = wrapped.artists[name];
        score[name] = (score[name] || 0) + (a.plays || 0) * 3;
        plays[name] = a.plays || 0;
        if (a.art) art[name] = a.art;
      });
    } catch (e) {}
    try {
      (liked || []).forEach(function (t) {
        var n = mainArtist(t.artist);
        score[n] = (score[n] || 0) + 4;
        if (t.art && !art[n]) art[n] = t.art;
      });
      (followed || []).forEach(function (n) { score[n] = (score[n] || 0) + 6; });
    } catch (e) {}
    // Fallback / fill: artists with most catalog songs (new user sees a real rail).
    var counts = {};
    CATALOG.forEach(function (t) {
      var n = mainArtist(t.artist);
      counts[n] = (counts[n] || 0) + 1;
      if (t.art && !art[n]) art[n] = t.art;
    });
    Object.keys(counts).forEach(function (n) { score[n] = (score[n] || 0) + counts[n] * 0.1; });
    return Object.keys(score)
      .sort(function (a, b) { return score[b] - score[a]; })
      .slice(0, 5)
      .map(function (n, i) {
        return { name: n, art: art[n] || '', rank: i + 1,
                 sub: plays[n] ? plays[n] + (plays[n] === 1 ? ' play' : ' plays') + ' by you'
                               : counts[n] + ' songs here' };
      });
  }

  function recommended() {
    var seed = null;
    try { seed = currentTrack(); } catch (e) {}
    if (!seed) { try { seed = (liked || [])[0] || null; } catch (e) {} }
    var list = [];
    if (seed && typeof similarSongs === 'function') {
      try { list = similarSongs(seed, [seed.id]) || []; } catch (e) { list = []; }
    }
    if (list.length < 5) {
      var seen = {};
      list.forEach(function (t) { seen[t.id] = 1; });
      CATALOG.slice(0, 15).forEach(function (t) {
        if (!seen[t.id] && (!seed || t.id !== seed.id)) list.push(t);
      });
    }
    return { seed: seed, tracks: list.slice(0, 5) };
  }

  /* ---------- render ---------- */
  var playSvg = '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/></svg>';

  function renderRail() {
    var artists = topArtists();
    var rec = recommended();
    rail.innerHTML =
      '<section class="rail-card">' +
        '<div class="rail-head"><div><span class="rail-kicker">Your rotation</span><h3>Top artists</h3></div></div>' +
        '<div class="rail-artists">' + artists.map(function (a) {
          return '<button class="rail-artist" data-artist="' + escHtml(a.name) + '">' +
            (a.art ? '<img src="' + escHtml(a.art) + '" alt="" loading="lazy">' : '<span class="rail-noart"></span>') +
            '<span class="rail-artist-meta"><b>' + escHtml(a.name) + '</b><small>' + escHtml(a.sub) + '</small></span>' +
            '<span class="rail-rank">' + ('0' + a.rank) + '</span></button>';
        }).join('') + '</div>' +
      '</section>' +
      '<section class="rail-card">' +
        '<div class="rail-head"><div><span class="rail-kicker">' +
          (rec.seed ? 'Because you played ' + escHtml(rec.seed.title) : 'Start here') +
          '</span><h3>Recommended</h3></div></div>' +
        '<div class="rail-recs">' + rec.tracks.map(function (t, i) {
          return '<button class="rail-rec" data-rec="' + i + '">' +
            (t.art ? '<img src="' + escHtml(t.art) + '" alt="" loading="lazy">' : '<span class="rail-noart"></span>') +
            '<span class="rail-rec-meta"><b>' + escHtml(t.title) + '</b><small>' + escHtml(t.artist) + '</small></span>' +
            '<span class="rail-play">' + playSvg + '</span></button>';
        }).join('') + '</div>' +
      '</section>' +
      '<section class="rail-card rail-np" id="railNp"></section>';

    rail.querySelectorAll('[data-artist]').forEach(function (b) {
      b.onclick = function () {
        if (typeof openArtist === 'function') openArtist(b.dataset.artist);
      };
    });
    rail.querySelectorAll('[data-rec]').forEach(function (b) {
      b.onclick = function () { playList(rec.tracks, +b.dataset.rec); };
    });
    syncNpCard(true);
  }

  /* ---------- Now Playing card ---------- */
  var lastNpKey = '';
  function lyricPreview() {
    try {
      var lines = (typeof currentLyrics !== 'undefined' && currentLyrics) || [];
      if (!lines.length) return '';
      var cur = 0;
      if (typeof engine !== 'undefined' && engine === 'yt' &&
          typeof ytPlayer !== 'undefined' && ytPlayer && ytPlayer.getCurrentTime) {
        cur = ytPlayer.getCurrentTime() || 0;
      } else if (typeof audio !== 'undefined' && audio) {
        cur = audio.currentTime || 0;
      }
      var off = 0;
      try { if (typeof lyricOffset === 'function') off = lyricOffset() || 0; } catch (e) {}
      var t = cur - off, active = -1;
      for (var i = 0; i < lines.length; i++) {
        if (lines[i].time <= t) active = i; else break;
      }
      var pick = active >= 0 ? lines[active] : lines[0];
      return pick && pick.text ? pick.text : '';
    } catch (e) { return ''; }
  }

  function syncNpCard(force) {
    var card = document.getElementById('railNp');
    if (!card) return;
    var t = null;
    try { t = currentTrack(); } catch (e) {}
    var line = t ? lyricPreview() : '';
    var key = (t ? t.id : 'none') + '|' + line;
    if (!force && key === lastNpKey) return;
    lastNpKey = key;
    if (!t) {
      var feat = CATALOG.find(function (x) { return x.title === 'Moonlight'; }) || CATALOG[0];
      card.innerHTML =
        '<div class="rail-head"><div><span class="rail-kicker">Now playing</span><h3>Nothing yet</h3></div></div>' +
        (feat && feat.art ? '<img class="rail-np-art" src="' + escHtml(feat.art) + '" alt="">' : '') +
        '<p class="rail-np-empty">Pick a song — full songs, free forever, no ads from us.</p>' +
        '<button class="btn btn-lime rail-np-cta" id="railNpPlay">' + playSvg + ' Play ' +
          escHtml(feat ? feat.title : 'something') + '</button>';
      var btn = document.getElementById('railNpPlay');
      if (btn && feat) btn.onclick = function () {
        playList([feat].concat(CATALOG.filter(function (x) { return x !== feat; }).slice(0, 24)), 0);
      };
      return;
    }
    card.innerHTML =
      '<div class="rail-head"><div><span class="rail-kicker">Now playing</span><h3>' +
        escHtml(t.title) + '</h3><p class="rail-np-artist">' + escHtml(t.artist) + '</p></div></div>' +
      (t.art ? '<img class="rail-np-art" src="' + escHtml(t.art) + '" alt="">' : '') +
      (line ? '<p class="rail-np-lyric">&ldquo;' + escHtml(line) + '&rdquo;</p>'
            : '<p class="rail-np-empty">Lyrics land here while it plays.</p>');
  }

  renderRail();
  // Vault decrypt + likes/follows land after first paint; refresh once settled,
  // and keep Recommended/NP honest as tracks change. Cheap: 1s tick, DOM
  // writes only when the NP key changes; full rail re-render on track change.
  var lastTrackId = '';
  setTimeout(renderRail, 1200);
  setInterval(function () {
    if (document.hidden || window.innerWidth < 1100 || !rail.offsetWidth) return;
    var t = null;
    try { t = currentTrack(); } catch (e) {}
    var id = t ? t.id : '';
    if (id !== lastTrackId) { lastTrackId = id; renderRail(); return; }
    syncNpCard(false);
  }, 1000);
})();
