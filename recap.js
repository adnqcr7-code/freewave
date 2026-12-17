// The story takes a snapshot on open. The dashboard can keep updating behind it.
const recap = (() => {
  const el = id => document.getElementById(id);
  const dialog = el('recap');
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.body.dataset.animMode === 'reduced';
  const since = () => 'Since ' + new Date(wrapped.since).toLocaleDateString(undefined,
    {month:'short', day:'numeric', year:'numeric'});
  const time = secs => secs < 60 ? [Math.ceil(secs), 'seconds'] : [minsOf(secs), 'minutes'];
  const count = (n, word) => n.toLocaleString() + ' ' + word + (n === 1 ? '' : 's');

  function personality() {
    const total = wrapped.totalSecs;
    const best = topEntries(wrapped.artists, 1)[0];
    const night = [22,23,0,1,2].reduce((sum,h) => sum + (wrapped.hours[h] || 0), 0);
    if (!total || wrapped.plays < 3) return ['Opening act', 'Your first few plays are setting the tone.'];
    if (night / total > .45) return ['Night owl', Math.round(night / total * 100) + '% of your listening happens between 10 PM and 3 AM.'];
    if (best && best[1].secs / total > .4) return ['Superfan', best[0] + ' got ' + Math.round(best[1].secs / total * 100) + '% of your listening time.'];
    if (Object.keys(wrapped.tracks).length > wrapped.plays * .7)
      return ['Song scout', 'You found ' + count(Object.keys(wrapped.tracks).length,'different track') + ' in ' + count(wrapped.plays,'play') + '.'];
    return ['Repeat DJ', count(wrapped.plays - Object.keys(wrapped.tracks).length,'play') + ' went to songs you’d heard before.'];
  }

  function update() {
    const ready = wrapped.totalSecs > 0;
    el('recapSince').textContent = ready ? since() : 'Play a song to unlock your story.';
    el('startRecap').textContent = ready ? '▶︎  Watch my story' : 'Find a song →';
    el('shareWrapped').hidden = !ready;
    el('wrappedBody').hidden = !ready;
  }

  function rankings(entries, songs) {
    return '<ol>' + entries.map(([name,t],i) => `<li style="--rank:${i}">
      <strong>0${i+1}</strong>
      ${t.art ? `<img src="${esc(t.art)}" alt="">` : ''}
      <div><b>${esc(songs ? t.title : name)}</b><small>${esc(songs ? t.artist : count(t.plays,'play'))}</small></div>
    </li>`).join('') + '</ol>';
  }

  function snapshot() {
    const artists = topEntries(wrapped.artists,5);
    const songs = topEntries(wrapped.tracks,5);
    const [value,unit] = time(wrapped.totalSecs);
    const [type,reason] = personality();
    const peak = Object.entries(wrapped.hours).sort((a,b) => b[1]-a[1])[0];
    const slides = [
      ['violet', since(), 'Your<br>Wrapped', 'Turn it up. This one’s yours.'],
      ['lime','You made time for music.',value.toLocaleString(),(value === 1 ? unit.slice(0,-1) : unit) + ' across ' + count(wrapped.plays,'play') + '.']
    ];
    if (artists.length) slides.push(['pink','Ranked by listening time','Top artists','',rankings(artists,false)]);
    if (songs.length) slides.push(['blue','Ranked by listening time','Top songs','',rankings(songs,true)]);
    if (peak) slides.push(['sun','Your peak listening hour',((+peak[0]%12)||12) + (+peak[0]>=12?' PM':' AM'),
      'Your speakers got their biggest workout around this time.']);
    slides.push(['violet','Your listening personality',type,esc(reason)],
      ['lime','That’s a wrap.', 'Keep the<br>receipt.', '',
        '<button id="saveStory">↓ Save share card</button><button id="againStory">↻ Replay</button>']);
    return slides;
  }

  let slides, index, paused, frame, elapsed, last;
  function toggle(value) {
    paused = value;
    el('storyPause').textContent = paused ? '▶︎' : 'Ⅱ';
    el('storyPause').setAttribute('aria-label', paused ? 'Resume story' : 'Pause story');
    last = performance.now();
    cancelAnimationFrame(frame);
    if (!paused) frame = requestAnimationFrame(tick);
  }
  function tick(now) {
    if (!dialog.open || paused) return;
    elapsed += Math.max(0, now-last);
    last = now;
    const progress = elapsed / (slides[index][4] ? 10500 : 6500);
    if (progress >= 1) return show(index + 1);
    el('storyProgress').children[index].style.setProperty('--fill',progress*100+'%');
    frame = requestAnimationFrame(tick);
  }
  function show(i) {
    index = i;
    el('storyFrame').scrollTop = 0;
    elapsed = 0;
    const [theme,label,title,sub,extra] = slides[i];
    const end = i === slides.length - 1;
    dialog.dataset.scene = theme;
    el('storyProgress').innerHTML = slides.map((_,n) =>
      `<i style="--fill:${n<i || end ? 100 : 0}%"></i>`).join('');
    el('storyFrame').innerHTML = `<article><small>${label}</small><h2>${title}</h2>${sub ? '<p>'+sub+'</p>' : ''}${extra || ''}</article>`;
    el('storyIndex').textContent = (i+1)+' / '+slides.length;
    el('storyBack').disabled = !i;
    el('storyNext').disabled = end;
    el('storyPause').hidden = end;
    toggle(end || paused);
    if (end) {
      el('saveStory').onclick = download;
      el('againStory').onclick = () => { paused = reduced(); show(0); };
    }
  }
  const step = delta => {
    if (index + delta >= 0 && index + delta < slides.length) show(index + delta);
  };
  el('startRecap').onclick = () => {
    if (!wrapped.totalSecs) return showView('search');
    slides = snapshot();
    paused = reduced();
    dialog.showModal();
    show(0);
  };
  el('storyBack').onclick = () => step(-1);
  el('storyNext').onclick = () => step(1);
  el('storyClose').onclick = () => dialog.close();
  el('storyPause').onclick = () => toggle(!paused);
  dialog.onclose = () => cancelAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => {
    if (dialog.open && document.hidden) toggle(true);
  });
  dialog.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
  };
  let start;
  dialog.ontouchstart = e => { start = e.touches[0]; };
  dialog.ontouchend = e => {
    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.clientX;
    if (Math.abs(dx) > Math.max(50,Math.abs(touch.clientY-start.clientY))) step(dx<0 ? 1 : -1);
  };

  async function download() {
    const c = document.createElement('canvas');
    c.width=1080; c.height=1350;
    const ctx = c.getContext('2d');
    ctx.fillStyle='#7000fa';
    ctx.fillRect(0,0,c.width,c.height);
    const cover = new Image();
    cover.src='assets/recap.webp';
    try { await cover.decode(); ctx.drawImage(cover,0,0,1080,608); } catch {}
    const label = (text,y,size,color='#fff',width=940) => {
      ctx.fillStyle=color;
      ctx.font='900 '+size+'px system-ui';
      ctx.fillText(text,65,y,width);
    };
    const lime='#ccff00';
    const [value,unit]=time(wrapped.totalSecs);
    label('FREEWAVE',105,44,lime);
    label('Wrapped',212,85,'#fff',440);
    label(since(),275,34);
    label(value.toLocaleString(),432,120,lime,400);
    label(value===1 ? unit.slice(0,-1) : unit,493,52);
    ctx.fillStyle='#141119'; ctx.fillRect(0,608,1080,742);
    label('TOP ARTISTS',703,36,lime);
    topEntries(wrapped.artists,3).forEach(([name],i)=>label((i+1)+'. '+name,792+i*78,58));
    const song=topEntries(wrapped.tracks,1)[0];
    if (song) {
      label('TOP SONG',1040,36,lime);
      label(song[1].title+' · '+song[1].artist,1120,52);
    }
    label(personality()[0]+' ✦ '+count(wrapped.plays,'play'),1270,54,'#ff59bd');
    const link=document.createElement('a');
    link.download='freewave-wrapped.png';
    link.href=c.toDataURL();
    link.click();
  }
  el('shareWrapped').onclick = download;
  return {update,personality};
})();
