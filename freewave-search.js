/* FREEWAVE smart search. Plain JS, no dependencies.
 *
 * "moonlight by xxxtenticon"  -> title: moonlight, artist: XXXTENTACION (typo fixed)
 * "songs by drake"            -> artist only: all Drake songs
 * "stand by me"               -> "by" is NOT treated as a tag unless the right
 *                                side looks like a real artist
 * "xxxtentacion - moonlight"  -> also works
 *
 * Usage:
 *   FreewaveSearch.addArtists(allSongs);                 // teach it your library's artists
 *   const out = await FreewaveSearch.search(q, {
 *     library: allSongs,
 *     fetchRemote: async (text) => youtubeSearch(text)   // optional, returns [{id,title,artist}]
 *   });
 *   out.tags     -> [{type:'artist',value:'XXXTENTACION'}, {type:'song',value:'moonlight'}]
 *   out.results  -> ranked songs
 */
(function (global) {
  const KNOWN = new Set([
    'Drake', 'The Weeknd', 'XXXTENTACION', 'Post Malone', 'Alan Walker', 'Billie Eilish',
    'Doja Cat', 'Juice WRLD', 'Kendrick Lamar', 'Travis Scott', 'The Kid LAROI',
    'Avicii', 'Martin Garrix', 'Playboi Carti', 'A Boogie wit da Hoodie', 'Kordhell',
  ]);

  const norm = (s) =>
    (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s&]/g, ' ').replace(/\s+/g, ' ').trim();

  function lev(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[n];
  }

  // 0..1 similarity, forgiving of typos and partial matches
  function sim(a, b) {
    a = norm(a); b = norm(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    let s = 1 - lev(a, b) / Math.max(a.length, b.length);
    if (a.length >= 3 && (b.includes(a) || a.includes(b))) s = Math.max(s, 0.88);
    const bt = b.split(' ');
    const at = a.split(' ');
    if (at.every((t) => bt.some((u) => u.startsWith(t)))) s = Math.max(s, 0.8); // "moon" ~ "moonlight"
    return s;
  }

  function addArtists(songs) {
    songs.forEach((s) => splitArtists(s.artist).forEach((a) => a && KNOWN.add(a)));
  }

  function splitArtists(text) {
    return (text || '').split(/\s*(?:,|&|\bx\b|\band\b|\bft\.?\b|\bfeat\.?\b|\bwith\b)\s*/i)
      .map((s) => s.trim()).filter((s) => s.length > 1);
  }

  // Best known-artist match for a piece of text
  function resolveArtist(text, threshold = 0.72) {
    if (!text || text.trim().length < 3) return null;
    let best = null, bestScore = 0;
    for (const name of KNOWN) {
      const s = sim(text, name);
      if (s > bestScore) { bestScore = s; best = name; }
    }
    return bestScore >= threshold ? { name: best, score: bestScore } : null;
  }

  /* ---------- Query parsing: "by" = artist tag ---------- */
  function parseQuery(raw) {
    let q = (raw || '').trim().replace(/\s+/g, ' ');
    q = q.replace(/^(?:songs?|music|tracks?|hits?)\s+(?=by\b)/i, ''); // "songs by drake"
    let title = q, artist = null, artistKnown = false;

    // "by" at the start: artist only
    let m = q.match(/^by\s+(.+)$/i);
    if (m) {
      title = '';
      const r = resolveArtist(m[1]);
      artist = r ? r.name : m[1]; artistKnown = !!r;
    } else {
      // try each " by " from the last to the first, prefer one that names a real artist
      const parts = q.split(/\s+by\s+/i);
      if (parts.length > 1) {
        let chosen = null;
        for (let i = parts.length - 1; i >= 1; i--) {
          const left = parts.slice(0, i).join(' by ');
          const right = parts.slice(i).join(' by ');
          const r = resolveArtist(right);
          if (r) { chosen = { left, right: r.name, known: true }; break; }
          if (!chosen) chosen = { left, right, known: false };
        }
        title = chosen.left; artist = chosen.right; artistKnown = chosen.known;
      } else if ((m = q.match(/^(.+?)\s+[-–:]\s+(.+)$/))) {
        // "artist - title" or "title - artist"
        const a = resolveArtist(m[1]), b = resolveArtist(m[2]);
        if (a && (!b || a.score >= b.score)) { artist = a.name; title = m[2]; artistKnown = true; }
        else if (b) { artist = b.name; title = m[1]; artistKnown = true; }
      } else {
        // whole query is just an artist name ("xxxtenticon")
        const r = resolveArtist(q, 0.8);
        if (r) { artist = r.name; title = ''; artistKnown = true; }
      }
    }
    const tags = [];
    if (artist) tags.push({ type: 'artist', value: artist, known: artistKnown });
    if (title.trim()) tags.push({ type: 'song', value: title.trim() });
    return { raw, title: title.trim(), artist, artistKnown, tags };
  }

  /* ---------- Cleaning messy YouTube results ---------- */
  function cleanResult(item) {
    let title = (item.title || '')
      .replace(/\((?:official|lyrics?|audio|video|music video|visualizer|hd|4k)[^)]*\)/gi, '')
      .replace(/\[(?:official|lyrics?|audio|video|hd|4k)[^\]]*\]/gi, '')
      .replace(/\s+/g, ' ').trim();
    let artist = (item.artist || item.channel || '').replace(/\s*(?:- topic|vevo|official)$/i, '').trim();
    const m = title.match(/^(.+?)\s+[-–]\s+(.+)$/); // "Artist - Title"
    if (m) { artist = m[1].trim(); title = m[2].trim(); }
    return { ...item, title, artist };
  }

  /* ---------- Scoring ---------- */
  function artistSim(song, wanted) {
    const names = splitArtists(song.artist);
    names.push(song.artist || '');
    return Math.max(...names.map((n) => sim(wanted, n)), 0);
  }

  function score(song, p) {
    const t = p.title ? sim(p.title, song.title) : 0;
    const a = p.artist ? artistSim(song, p.artist) : 0;
    if (p.title && p.artist) {
      let s = 0.55 * t + 0.45 * a;
      if (a < 0.5) s *= 0.6; // wrong artist: heavy penalty
      return s;
    }
    if (p.artist) return a;
    if (p.title) return Math.max(t, 0.6 * sim(p.title, song.artist));
    return 0;
  }

  /* ---------- Main entry ---------- */
  async function search(query, { library = [], fetchRemote, minScore = 0.4, limit = 30 } = {}) {
    const parsed = parseQuery(query);
    if (!parsed.tags.length) return { parsed, tags: [], results: [] };

    let pool = library.slice();
    if (fetchRemote) {
      try {
        const text = [parsed.artist, parsed.title].filter(Boolean).join(' ');
        const remote = (await fetchRemote(text || query)).map(cleanResult);
        addArtists(remote.filter((r) => parsed.artist && sim(parsed.artist, r.artist) > 0.85));
        pool = pool.concat(remote);
      } catch (e) { /* offline or quota: fall back to library only */ }
    }

    const seen = new Set();
    const results = pool
      .map((s) => ({ ...s, _score: score(s, parsed) }))
      .filter((s) => s._score >= minScore)
      .sort((a, b) => b._score - a._score)
      .filter((s) => { const k = s.id || norm(s.title + s.artist); if (seen.has(k)) return false; seen.add(k); return true; })
      .slice(0, limit);

    return { parsed, tags: parsed.tags, results };
  }

  // Draws removable tag chips above results. onRemove(type) lets you re-run the search.
  function renderTags(container, tags, onRemove) {
    container.innerHTML = '';
    tags.forEach((t) => {
      const el = document.createElement('button');
      el.className = 'chip active';
      el.textContent = (t.type === 'artist' ? 'Artist: ' : 'Song: ') + t.value + '  ✕';
      el.onclick = () => onRemove && onRemove(t.type);
      container.appendChild(el);
    });
  }

  global.FreewaveSearch = { parseQuery, search, cleanResult, addArtists, renderTags, sim };
})(window);
