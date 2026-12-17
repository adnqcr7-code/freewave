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

  function personality(data = wrapped) {
    const total = data.totalSecs;
    const best = topEntries(data.artists, 1)[0];
    const night = [22,23,0,1,2].reduce((sum,h) => sum + (data.hours[h] || 0), 0);
    if (!total || data.plays < 3) return ['Opening act', 'Your first few plays are setting the tone.'];
    if (night / total > .45) return ['Night owl', Math.round(night / total * 100) + '% of your listening happens between 10 PM and 3 AM.'];
    if (best && best[1].secs / total > .4) return ['Superfan', best[0] + ' got ' + Math.round(best[1].secs / total * 100) + '% of your listening time.'];
    if (Object.keys(data.tracks).length > data.plays * .7)
      return ['Song scout', 'You found ' + count(Object.keys(data.tracks).length,'different track') + ' in ' + count(data.plays,'play') + '.'];
    return ['Repeat DJ', count(data.plays - Object.keys(data.tracks).length,'play') + ' went to songs you’d heard before.'];
  }

  function monthId(date, offset = 0) {
    const d = new Date(date.getFullYear(), date.getMonth()+offset, 1);
    return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
  }
  const monthDate = key => new Date(key+'-01T12:00:00');
  const monthTitle = key => monthDate(key).toLocaleDateString(undefined,{month:'long',year:'numeric'});
  const duration = secs => {
    const [val,unit] = time(secs);
    return count(val,unit.slice(0,-1));
  };

  // Keep small counts keyed by song ID. Reuse existing song metadata in the vault.
  function logMonth(track,date,seconds) {
    const key = monthId(date);
    const history = wrapped.monthDetails ||= {};
    const month = history[key] ||= {tracks:{},hours:Array(24).fill(0),start:date.getTime()};
    const song = month.tracks[track.id] ||= {plays:0,secs:0};
    // A song can keep playing through midnight into the next month.
    if (!seconds || !song.plays) song.plays++;
    song.secs += seconds;
    month.hours[date.getHours()] += seconds;
  }

  function monthlyData(key) {
    const month = wrapped.monthDetails?.[key];
    const tracks = Object.create(null), artists = Object.create(null);
    const totalSecs = wrapped.months[key];
    let plays = 0, measured = 0;
    for (const [id,counts] of Object.entries(month?.tracks || {})) {
      const song = wrapped.tracks[id];
      if (!song || !counts.secs) continue;
      tracks[id] = {...song,...counts};
      const artist = artists[song.artist] ||= {plays:0,secs:0,art:song.art};
      artist.secs += counts.secs;
      artist.plays += counts.plays;
      plays += counts.plays;
      measured += counts.secs;
    }
    return {tracks, artists, totalSecs, plays, hours:month?.hours || [], key,
      partial:measured < totalSecs, start:month?.start};
  }

  function trendText(key) {
    const previous = wrapped.months[monthId(monthDate(key),-1)];
    if (!previous) return 'No listening time recorded for the previous month.';
    const change = wrapped.months[key]-previous;
    const period = key === monthId(new Date()) ? ' so far compared with last month’s total.' : ' than the previous month.';
    return change ? duration(Math.abs(change)) + (change>0?' more':' less') + period : 'The same total as the previous month.';
  }

  const insights = document.createElement('section');
  insights.className = 'wrap-box month-insights';
  insights.innerHTML = `<div class="month-head"><h3>Monthly Wrapped</h3>
    <select aria-label="Recap month" id="monthSelect"></select></div>
    <div id="monthlySummary"></div>
    <div id="trendChart"></div>
    <button id="watchMonth">▶︎ Watch month</button>
    <h3>All-time milestones</h3><div id="monthBadges"></div>`;
  document.querySelector('.recap-cover').after(insights);
  const monthSelect = el('monthSelect');
  monthSelect.onchange = showMonth;

  function showMonth() {
    const key = monthSelect.value;
    if (!key) return;
    const month = monthlyData(key);
    const top = topEntries(month.tracks,1)[0]?.[1];
    const note = month.partial ? (month.start
      ? 'Rankings since '+new Date(month.start).toLocaleDateString()
      : 'Only listening time is available for this month.') : '';
    el('monthlySummary').innerHTML = `<b>${duration(month.totalSecs)}</b>
      <p>${trendText(key)}</p>
      ${top ? '<p>Top song · '+esc(top.title)+' by '+esc(top.artist)+'</p>' : ''}
      ${note ? '<p>'+note+'</p>' : ''}`;
    const keys = Array.from({length:6},(_,i) => monthId(monthDate(key), i-5));
    const peak = Math.max(...keys.map(k=>wrapped.months[k] || 0),1);
    el('trendChart').innerHTML = keys.map(k => {
      const secs = wrapped.months[k] || 0;
      const label = monthTitle(k)+' · '+duration(secs);
      return `<button data-month="${k}" aria-label="${label}" title="${label}" ${secs?'':'disabled'}>
        <i style="height:${Math.max(3,100*secs/peak)}%"></i>
        ${monthDate(k).toLocaleDateString(undefined,{month:'short'})}</button>`;
    }).join('');
  }
  el('trendChart').onclick = e => {
    const key = e.target.closest('button')?.dataset.month;
    if (key && wrapped.months[key]) {
      monthSelect.value=key;
      showMonth();
      monthSelect.focus({preventScroll:true});
    }
  };
  el('watchMonth').onclick = () => openStory(monthlyData(monthSelect.value));

  function updateInsights() {
    const keys = Object.keys(wrapped.months).filter(k=>/^\d{4}-\d{2}$/.test(k) && wrapped.months[k]>0).sort().reverse();
    insights.hidden = !keys.length;
    if (!keys.length) {
      monthSelect.replaceChildren();
      for (const id of ['monthlySummary','trendChart','monthBadges']) el(id).replaceChildren();
      return;
    }
    if (keys.join() !== Array.from(monthSelect.options,o=>o.value).join()) {
      const previous = monthSelect.value;
      monthSelect.replaceChildren(...keys.map(key=>new Option(monthTitle(key),key)));
      if (keys.includes(previous)) monthSelect.value = previous;
    }
    showMonth();
    const badges = [
      ['Artists',Object.keys(wrapped.artists).length,[5,10,25,50,100,250]],
      ['Hours',Math.floor(wrapped.totalSecs/3600),[1,10,25,50,100,500]],
      ['Songs',Object.keys(wrapped.tracks).length,[10,25,50,100,250,500]]
    ];
    el('monthBadges').innerHTML = badges.map(([title,amount,goals])=>{
      const next = goals.find(g=>g>amount);
      const earned = goals.filter(g=>g<=amount).pop();
      return `<div><b>${title}</b><strong>${earned?'✦ '+earned:'☆'}</strong>
        <progress aria-label="${title}" max="${next || amount}" value="${amount}"></progress>
        <small>${next?amount+' / '+next:'All unlocked'}</small></div>`;
    }).join('');
  }

  function update() {
    updateInsights();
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

  function snapshot(data) {
    const artists = topEntries(data.artists,5);
    const songs = topEntries(data.tracks,5);
    const [value,unit] = time(data.totalSecs);
    const [type,reason] = personality(data);
    const peak = Object.entries(data.hours).sort((a,b) => b[1]-a[1])[0];
    const slides = [
      ['violet', data.key ? monthTitle(data.key) : since(), 'Your<br>Wrapped', 'Turn it up. This one’s yours.'],
      ['lime','You made time for music.',value.toLocaleString(),(value === 1 ? unit.slice(0,-1) : unit) + (data.partial ? ' of music.' : ' across ' + count(data.plays,'play') + '.')]
    ];
    if (data.key) slides.push(['sun','Listening trend',monthTitle(data.key),trendText(data.key)]);
    if (data.partial && artists.length) slides.push(['blue','Your rankings','New stats','Song and artist breakdowns start on '+new Date(data.start).toLocaleDateString()+'.']);
    if (artists.length) slides.push(['pink','Ranked by listening time','Top artists','',rankings(artists,false)]);
    if (songs.length) slides.push(['blue','Ranked by listening time','Top songs','',rankings(songs,true)]);
    if (peak && peak[1]) slides.push(['sun','Your peak listening hour',((+peak[0]%12)||12) + (+peak[0]>=12?' PM':' AM'),
      'Your speakers got their biggest workout around this time.']);
    if (!data.partial) slides.push(['violet','Your listening personality',type,esc(reason)]);
    slides.push(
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
      el('saveStory').onclick = () => download(storyData);
      el('againStory').onclick = () => { paused = reduced(); show(0); };
    }
  }
  const step = delta => {
    if (index + delta >= 0 && index + delta < slides.length) show(index + delta);
  };
  let storyData;
  el('startRecap').onclick = () => wrapped.totalSecs ? openStory(wrapped) : showView('search');
  function openStory(data) {
    storyData = data;
    slides = snapshot(data);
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

  async function download(data) {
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
    const [value,unit]=time(data.totalSecs);
    label('FREEWAVE',105,44,lime);
    label('Wrapped',212,85,'#fff',440);
    label(data.key ? monthTitle(data.key) : since(),275,34);
    label(value.toLocaleString(),432,120,lime,400);
    label(value===1 ? unit.slice(0,-1) : unit,493,52);
    ctx.fillStyle='#141119'; ctx.fillRect(0,608,1080,742);
    if (Object.keys(data.artists).length) label('TOP ARTISTS',703,36,lime);
    else if (data.key) label(trendText(data.key),860,46,lime);
    topEntries(data.artists,3).forEach(([name],i)=>label((i+1)+'. '+name,792+i*78,58));
    const song=topEntries(data.tracks,1)[0];
    if (song) {
      label('TOP SONG',1040,36,lime);
      label(song[1].title+' · '+song[1].artist,1120,52);
    }
    if (data.partial) label(data.start ? 'Rankings since '+new Date(data.start).toLocaleDateString() : monthTitle(data.key),1270,48,'#ff59bd');
    else label(personality(data)[0]+' ✦ '+count(data.plays,'play'),1270,54,'#ff59bd');
    const link=document.createElement('a');
    link.download=data.key ? 'freewave-'+data.key+'.png' : 'freewave-wrapped.png';
    link.href=c.toDataURL();
    link.click();
  }
  el('shareWrapped').onclick = () => download(wrapped);
  return {update,personality,logMonth};
})();
