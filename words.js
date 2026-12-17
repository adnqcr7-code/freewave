// Freewave's lyric providers supply line timestamps. Estimate beats between
// them without altering the original text used for sharing lyric cards.
(() => {
  const panel = $('#lyricsPanel');
  const lines = $('#lyricsBody');
  const preview = $('#npLyricsLines');
  const options = document.createElement('section');
  options.id = 'wordTools';
  options.hidden = true;
  options.innerHTML = `
    <label><input type="checkbox" checked> Highlight words · estimated timing</label>
    <details>
      <summary>Translate lyrics</summary>
      <div class="wordLanguages">
        <select aria-label="Original language"></select> →
        <select aria-label="Translation language"></select>
        <button type="button" id="wordTranslate">Translate</button>
      </div>
      <small id="wordStatus" role="status"></small>
      <details>
        <summary>Paste my own translation</summary>
        <textarea rows="4" aria-label="Translated lines" placeholder="One translated line per original line"></textarea>
        <button type="button" id="wordPaste">Apply translation</button>
      </details>
      <button type="button" id="wordClear" hidden>Remove translation</button>
    </details>`;
  lines.before(options);
  const [source, target] = options.querySelectorAll('select');
  const languages = {en:'English', es:'Spanish', ar:'Arabic', fr:'French', de:'German',
    hi:'Hindi', it:'Italian', ja:'Japanese', ko:'Korean', pt:'Portuguese', ru:'Russian',
    tr:'Turkish', ur:'Urdu', zh:'Chinese'};
  for (const [code, label] of Object.entries(languages)) {
    source.add(new Option(label, code));
    target.add(new Option(label, code));
  }
  target.value = navigator.language.split('-')[0];
  if (!target.value || target.value === source.value) target.value = 'es';

  const button = $('#wordTranslate');
  const clear = $('#wordClear');
  const status = $('#wordStatus');
  const toggle = options.querySelector('input');
  const manual = options.querySelector('textarea');
  const supported = typeof window.Translator?.create === 'function';
  button.disabled = !supported;
  const hint = supported ? 'Translated on this device. Your browser may download a language pack.'
    : 'This browser has no local translator. Paste translated lines below.';
  if (!supported) options.querySelector('.wordLanguages').hidden = true;

  let job;
  function cancel() {
    job?.abort();
    job = null;
    button.disabled = !supported;
  }
  function setTranslation(texts) {
    Array.from(lines.children).forEach((node, i) => {
      if (texts?.[i]) node.dataset.translation = texts[i];
      else delete node.dataset.translation;
    });
    clear.hidden = !texts;
    status.textContent = texts ? 'Translation shown below each line.' : hint;
  }
  clear.onclick = () => { cancel(); setTranslation(null); };
  source.onchange = target.onchange = clear.onclick;
  $('#wordPaste').onclick = () => {
    const texts = manual.value.trim().split(/\r?\n/);
    if (!manual.value.trim() || texts.length !== currentLyrics.length) {
      status.textContent = 'Please paste ' + currentLyrics.length + ' lines to match this song.';
      return;
    }
    cancel();
    setTranslation(texts);
  };

  button.onclick = async () => {
    if (source.value === target.value) {
      status.textContent = 'Choose two different languages.';
      return;
    }
    cancel();
    const active = job = new AbortController();
    const data = currentLyrics;
    const pair = {sourceLanguage: source.value, targetLanguage: target.value};
    let translator;
    status.textContent = 'Preparing translation…';
    button.disabled = true;
    try {
      translator = await Translator.create({...pair, signal: active.signal});
      const texts = [];
      const known = new Map();
      for (const {text} of data) {
        if (active.signal.aborted || data !== currentLyrics) return;
        if (!known.has(text)) known.set(text, await translator.translate(text, {signal:active.signal}));
        texts.push(known.get(text));
      }
      if (!active.signal.aborted && data === currentLyrics) setTranslation(texts);
    } catch {
      if (!active.signal.aborted) status.textContent = 'Translation unavailable. Try another language pair or paste your own.';
    } finally {
      translator?.destroy?.();
      if (job === active) cancel();
    }
  };

  // Rebuild only the current line, and only when the active line changes.
  const painting = new Map();
  function reset(container) {
    const state = painting.get(container);
    if (!state) return;
    state.row.textContent = state.text;
    painting.delete(container);
  }
  function paint(container, seconds) {
    const row = container.querySelector('.on');
    if (!row) return reset(container);
    let state = painting.get(container);
    if (row !== state?.row) {
      reset(container);
      const index = Array.prototype.indexOf.call(container.children, row);
      const line = lyricLines[index];
      if (!line || line.text !== row.textContent) return;
      const words = [];
      const parts = line.text.split(/(\s+)/).map(token => {
        if (!token.trim()) return token;
        const node = document.createElement('i');
        node.textContent = token;
        words.push(node);
        return node;
      });
      if (!words.length) return;
      row.replaceChildren(...parts);
      const gap = lyricLines[index+1]?.time - line.time;
      // Long instrumental gaps should not leave the last word hanging.
      const duration = Math.min(gap > 0 ? gap : words.length * .4, words.length * .8);
      state = {row, text:line.text, words, start:line.time, duration, last:-1};
      painting.set(container, state);
    }
    const position = (seconds - state.start) / state.duration;
    const active = position >= 0 && position < 1 ? Math.floor(position * state.words.length) : -1;
    if (state.last === active) return;
    state.words[state.last]?.classList.remove('word-now');
    state.words[active]?.classList.add('word-now');
    state.last = active;
  }
  let timer;
  function refresh() {
    clearInterval(timer);
    const enabled = toggle.checked && lyricLines.length && !document.hidden;
    const full = enabled && panel.classList.contains('show');
    const compact = enabled && !$('#nowPlaying').hidden && !$('#nowPlaying').classList.contains('focus-listening');
    if (!full) reset(lines);
    if (!compact) reset(preview);
    if (!full && !compact) return;
    timer = setInterval(() => {
      const t = engine === 'yt' ? (ytReady && ytPlayer ? ytPlayer.getCurrentTime() : 0) : audio.currentTime;
      const seconds = t - lyricOffset();
      if (full) paint(lines, seconds);
      if (compact) paint(preview, seconds);
    }, 90);
  }
  toggle.onchange = refresh;
  document.addEventListener('visibilitychange', refresh);
  const visibility = new MutationObserver(refresh);
  visibility.observe(panel, {attributes:true, attributeFilter:['class']});
  visibility.observe($('#nowPlaying'), {attributes:true, attributeFilter:['hidden','class']});
  new MutationObserver(() => {
    cancel();
    manual.value = '';
    clear.hidden = true;
    status.textContent = hint;
    options.hidden = !currentLyrics.length;
    toggle.parentElement.hidden = !lyricLines.length;
    refresh();
  }).observe(lines,{childList:true});
})();
