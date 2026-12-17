/* FREEWAVE category filter. Plain JS, no dependencies.
 *
 * Two ways a song gets categorized:
 *  1) categorize(song)   -> reads title/artist/tags (works for YouTube songs)
 *  2) analyzeFile(file)  -> actually listens to your own uploaded files
 *                           (BPM, energy, brightness -> mood)
 *
 * YouTube plays inside an iframe, so the browser can't hear that audio.
 * That's why YouTube songs use metadata and local files use real analysis.
 */
(function (global) {
  const CATEGORIES = {
    // genres
    kpop: { label: "K-pop" },
    hiphop:  { label: 'Hip-Hop' },
    rnb:     { label: 'R&B' },
    pop:     { label: 'Pop' },
    electronic: { label: 'Electronic' },
    phonk:   { label: 'Phonk' },
    lofi:    { label: 'Lo-fi' },
    nightcore: { label: 'Nightcore' },
    rock:    { label: 'Rock' },
    throwback: { label: 'Throwbacks' },
    // moods
    chill:   { label: 'Chill' },
    hype:    { label: 'Hype' },
    workout: { label: 'Workout' },
    latenight: { label: 'Late Night' },
    sad:     { label: 'Sad' },
    party:   { label: 'Party' },
    focus:   { label: 'Focus' },
  };

  // Known artists -> categories. Add your own.
  const ARTISTS = {
    'drake': ['hiphop', 'rnb'],
    'the weeknd': ['rnb', 'pop', 'latenight'],
    'xxxtentacion': ['hiphop', 'sad'],
    'post malone': ['hiphop', 'pop'],
    'alan walker': ['electronic', 'chill'],
    'avicii': ['electronic', 'party'],
    'garrix': ['electronic', 'party'],
    'billie eilish': ['pop', 'latenight'],
    'doja cat': ['pop', 'party'],
    'juice wrld': ['hiphop', 'sad'],
    'kendrick': ['hiphop'],
    'travis scott': ['hiphop', 'hype'],
    'the kid laroi': ['pop', 'sad'],
    'kordhell': ['phonk', 'hype'],
    'a boogie': ['hiphop', 'rnb'],
    'juice wrld': ['hiphop', 'sad', 'latenight'],
    'glass animals': ['pop', 'chill'],
    'ed sheeran': ['pop', 'chill'],
    'imagine dragons': ['pop', 'rock', 'workout'],
    'shawn mendes': ['pop'],
    'lewis capaldi': ['pop', 'sad'],
    'tones and i': ['pop'],
    'maroon 5': ['pop', 'party'],
    'halsey': ['pop', 'sad'],
    'ariana grande': ['pop', 'rnb', 'party'],
    'marshmello': ['electronic', 'party'],
    'lady gaga': ['pop', 'party'],
    'lil nas x': ['hiphop', 'pop', 'party'],
    'dj snake': ['electronic', 'party'],
    'john newman': ['pop', 'rnb'],
    'onerepublic': ['pop'],
    'david guetta': ['electronic', 'party'],
    'chainsmokers': ['electronic', 'pop', 'party'],
    'dua lipa': ['pop', 'party'],
    'calvin harris': ['electronic', 'party'],
    'harry styles': ['pop', 'chill'],
    'justin bieber': ['pop', 'rnb'],
    'sam smith': ['pop', 'rnb', 'sad'],
    'john legend': ['rnb', 'chill'],
    'adele': ['pop', 'sad'],
    'taylor swift': ['pop'],
    'mark ronson': ['pop', 'party'],
    'bruno mars': ['pop', 'rnb', 'party'],
    'silk sonic': ['rnb', 'chill'],
    'j. cole': ['hiphop'],
    '21 savage': ['hiphop', 'hype'],
    'dababy': ['hiphop', 'hype'],
    'roddy ricch': ['hiphop'],
    'future': ['hiphop', 'hype'],
    'lil baby': ['hiphop'],
    'cardi b': ['hiphop', 'party'],
    'sabrina carpenter': ['pop', 'party'],
    'khalid': ['rnb', 'chill', 'latenight'],
    'benny blanco': ['pop'],
    'zayn': ['pop', 'rnb', 'latenight'],
    'sia': ['pop'],
    'zedd': ['electronic', 'party'],
    'rihanna': ['pop', 'rnb', 'party'],
    'beyoncé': ['pop', 'rnb'],
    'beyonce': ['pop', 'rnb'],
  };

  // The tag a song was filed under in the library counts as a strong signal.
  const TAG_SEEDS = {
    rock: ['rock'], kpop: ['kpop', 'pop'], rnb: ['rnb'],
    hiphop: ['hiphop'], rap: ['hiphop'], drake: ['hiphop', 'rnb'], post: ['hiphop', 'pop'],
    pop: ['pop'], emotional: ['sad', 'latenight'], weeknd: ['rnb', 'latenight'],
    xxx: ['hiphop', 'sad'], laroi: ['pop', 'sad'],
    electronic: ['electronic'], walker: ['electronic', 'chill'],
    chill: ['chill'], throwback: ['throwback'],
  };

  // Keyword rules on title + artist + tags. [regex, category, weight]
  const RULES = [
    [/\b(lo-?fi|lofi|study beats)\b/i, 'lofi', 3],
    [/\b(lo-?fi|chill|relax|calm|slowed|reverb)\b/i, 'chill', 2],
    [/\b(nightcore|sped up)\b/i, 'nightcore', 3],
    [/\b(phonk|drift|cowbell)\b/i, 'phonk', 3],
    [/\b(edm|remix|club|house|techno|trance|dubstep|bass boosted)\b/i, 'electronic', 2],
    [/\b(rap|trap|hip.?hop|freestyle|drill)\b/i, 'hiphop', 2],
    [/\b(r&b|rnb|soul|slow jam)\b/i, 'rnb', 2],
    [/\b(rock|punk|metal|grunge|guitar)\b/i, 'rock', 2],
    [/\b(sad|cry|tears|lonely|heartbreak|alone|broken|goodbye|miss you)\b/i, 'sad', 2],
    [/\b(night|midnight|drive|3am|moon|dark)\b/i, 'latenight', 2],
    [/\b(party|dance|club|tonight|turn up)\b/i, 'party', 2],
    [/\b(gym|workout|pump|beast|fire|savage|run)\b/i, 'workout', 2],
    [/\b(focus|study|concentration|instrumental)\b/i, 'focus', 2],
    [/\b(hype|banger|mosh|rage)\b/i, 'hype', 2],
  ];

  // Memory-only cache: FREEWAVE keeps user data in its encrypted vault,
  // and categories are cheap to recompute, so nothing is stored in plain text.
  const cache = {};
  const saveCache = () => {};

  /* ---------- 1) Metadata classifier ---------- */
  function categorize(song, { minScore = 2, max = 4 } = {}) {
    if (song.id && cache[song.id]) return cache[song.id];
    const scores = {};
    const add = (c, w) => { scores[c] = (scores[c] || 0) + w; };

    (TAG_SEEDS[song.tag] || []).forEach((c) => add(c, 4));
    const artist = (song.artist || '').toLowerCase();
    for (const name in ARTISTS) {
      if (artist.includes(name)) ARTISTS[name].forEach((c) => add(c, 3));
    }
    const text = [song.title, song.artist, ...(song.tags || [])].filter(Boolean).join(' ');
    for (const [re, cat, w] of RULES) if (re.test(text)) add(cat, w);

    const result = Object.entries(scores)
      .filter(([, s]) => s >= minScore)
      .sort((a, b) => b[1] - a[1])
      .slice(0, max)
      .map(([c]) => c);
    if (!result.length) result.push('uncategorized');
    if (song.id) { cache[song.id] = result; saveCache(); }
    return result;
  }

  /* ---------- 2) Real audio analysis for uploaded files ---------- */
  async function analyzeFile(file) {
    const AC = global.AudioContext || global.webkitAudioContext;
    const ctx = new AC();
    const audio = await ctx.decodeAudioData(await file.arrayBuffer());
    ctx.close();

    // Mono, middle 30s (enough to judge a song, fast to compute)
    const sr = audio.sampleRate;
    const data = audio.getChannelData(0);
    const len = Math.min(data.length, sr * 30);
    const start = Math.max(0, Math.floor((data.length - len) / 2));
    const seg = data.subarray(start, start + len);

    const hop = 512;
    const frames = Math.floor(seg.length / hop);
    const env = new Float32Array(frames);
    let sumSq = 0, zc = 0;
    for (let f = 0; f < frames; f++) {
      let e = 0;
      for (let i = f * hop; i < (f + 1) * hop; i++) {
        const v = seg[i];
        e += v * v;
        if (i > 0 && (v >= 0) !== (seg[i - 1] >= 0)) zc++;
      }
      env[f] = Math.sqrt(e / hop);
      sumSq += e;
    }
    const energy = Math.sqrt(sumSq / (frames * hop));          // loudness, ~0..0.5
    const brightness = zc / (frames * hop);                      // zero-cross rate ~ treble

    // Onset curve -> autocorrelation -> BPM
    const onset = new Float32Array(frames);
    for (let f = 1; f < frames; f++) onset[f] = Math.max(0, env[f] - env[f - 1]);
    const fps = sr / hop;
    let bestLag = 0, best = 0;
    for (let bpm = 60; bpm <= 180; bpm++) {
      const lag = Math.round((60 / bpm) * fps);
      let s = 0;
      for (let f = lag; f < frames; f++) s += onset[f] * onset[f - lag];
      if (s > best) { best = s; bestLag = lag; }
    }
    let bpm = bestLag ? Math.round((60 * fps) / bestLag) : 0;
    while (bpm && bpm < 70) bpm *= 2;
    while (bpm > 170) bpm = Math.round(bpm / 2);

    return { bpm, energy, brightness, categories: moodFromFeatures({ bpm, energy, brightness }) };
  }

  // Rough thresholds, tune these against your own library.
  function moodFromFeatures({ bpm, energy, brightness }) {
    const out = [];
    if (energy < 0.1 && bpm < 100) out.push('chill');
    if (energy < 0.07) out.push('focus');
    if (bpm >= 125 && energy > 0.18) out.push('hype', 'workout');
    if (bpm >= 115 && energy > 0.12 && brightness > 0.08) out.push('party');
    if (bpm < 95 && brightness < 0.05) out.push('latenight');
    if (bpm < 85 && energy < 0.14) out.push('sad');
    if (bpm >= 160) out.push('nightcore');
    return out.length ? out : ['uncategorized'];
  }

  /* ---------- Filtering + UI ---------- */
  // mode 'any' = song matches at least one selected; 'all' = must match every one
  function filterSongs(songs, selected, mode = 'any') {
    if (!selected.length) return songs;
    return songs.filter((s) => {
      const cats = s.categories || categorize(s);
      return mode === 'all'
        ? selected.every((c) => cats.includes(c))
        : selected.some((c) => cats.includes(c));
    });
  }

  // Groups songs by category: { hiphop: [songs], chill: [songs], ... }
  function groupByCategory(songs) {
    const groups = {};
    songs.forEach((s) => {
      (s.categories || categorize(s)).forEach((c) => (groups[c] = groups[c] || []).push(s));
    });
    return groups;
  }

  // Renders toggle chips. onChange(selectedIds[]) fires on every tap.
  function renderChips(container, onChange, { only } = {}) {
    const selected = new Set();
    container.innerHTML = '';
    Object.keys(CATEGORIES).filter((id) => !only || only.includes(id)).forEach((id) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.textContent = CATEGORIES[id].label;
      b.setAttribute('aria-pressed', 'false');
      b.onclick = () => {
        selected.has(id) ? selected.delete(id) : selected.add(id);
        b.classList.toggle('active', selected.has(id));
        b.setAttribute('aria-pressed', selected.has(id));
        onChange([...selected]);
      };
      container.appendChild(b);
    });
  }

  global.FreewaveFilter = {
    CATEGORIES, categorize, analyzeFile, filterSongs, groupByCategory, renderChips,
  };
})(window);
