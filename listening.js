(() => {
  const panel = $('#nowPlaying');
  const art = $('#npArt');
  const focus = $('#focusMode');
  const visual = $('#spectrumMode');
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 640;
  canvas.id = 'soundOrbit';
  const ctx = canvas.getContext('2d');
  canvas.setAttribute('role','button');
  canvas.tabIndex=0;
  canvas.title='Switch visualizer';
  canvas.onclick=()=>visual.click();
  canvas.onkeydown=e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();visual.click();}
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let mode = 0, analyser, data, frame, last = 0;
  let color = '#abdafe';

  // The analyser taps the existing EQ graph without changing the audio path.
  function draw(now) {
    if (now - last < 40) { frame=requestAnimationFrame(draw); return; }
    last = now;
    const local = eqCtx && eqFilters.length && engine==='audio' &&
      (audio===audioEqEl || audio===secondLocal);
    if (local && !analyser) {
      analyser = eqCtx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = .82;
      data = new Uint8Array(analyser.frequencyBinCount);
      eqFilters.at(-1).connect(analyser);
    }
    if (local) analyser.getByteFrequencyData(data);
    const running = document.body.classList.contains('playing');
    const moving = running && !reduced.matches && prefs.anim==='on';
    const t = moving ? now / 950 : 0;
    const gradient = ctx.createLinearGradient(0,0,640,640);
    gradient.addColorStop(0, '#fff');
    gradient.addColorStop(.5, color);
    gradient.addColorStop(1, '#a084ff');
    ctx.clearRect(0,0,640,640);
    ctx.strokeStyle=gradient;
    ctx.lineCap='round';
    ctx.lineWidth=6;
    for (let i=0; i<112; i++) {
      const phase = i / 112;
      const theta = phase * Math.PI * 2;
      const amplitude = local && running ? data[Math.floor(1+Math.pow(Math.abs(phase*2-1),2)*245)]/255
        : .5 + .26*Math.sin(theta*5+t*3) + .2*Math.sin(theta*9-t*4);
      const x = Math.cos(theta), y = Math.sin(theta);
      const inner = mode===1 ? 150 : 88+30*Math.sin(theta*3+t*2);
      const outer = inner + 10 + amplitude*(mode===1?140:165);
      ctx.beginPath();
      ctx.moveTo(320+x*inner,320+y*inner);
      ctx.lineTo(320+x*outer,320+y*outer);
      ctx.stroke();
    }
    if (moving) frame = requestAnimationFrame(draw);
  }
  function sync() {
    cancelAnimationFrame(frame);
    if (!mode || panel.hidden || document.hidden) return;
    if (!canvas.isConnected) art.append(canvas);
    color = getComputedStyle(document.documentElement).getPropertyValue('--song-accent').trim() || '#abdafe';
    const local = engine === 'audio' && (audio===audioEqEl || audio===secondLocal) && eqFilters.length;
    canvas.setAttribute('aria-label',local?'Live audio spectrum':'Ambient animation');
    art.dataset.effect = (local ? 'Live spectrum' : 'Ambient motion') + ' · ' + (mode===1?'Orbit':'Bloom');
    last = -100;
    draw(performance.now());
  }
  visual.onclick = () => {
    mode=(mode+1)%3;
    visual.setAttribute('aria-pressed',String(!!mode));
    visual.textContent=['Visualizer','Orbit','Bloom'][mode];
    art.classList.toggle('visualizing',!!mode);
    if (!mode) { canvas.remove(); visual.focus(); }
    sync();
  };
  focus.onclick = () => {
    const active=panel.classList.toggle('focus-listening');
    focus.setAttribute('aria-pressed',String(active));
    focus.textContent=active?'Exit focus':'Focus';
    panel.scrollTop=0;
    lyricsPreviewActive=-1;
  };
  $('#nowBox').onkeydown=e=>{
    if (e.key==='Enter'||e.key===' ') {e.preventDefault();e.stopPropagation();openNowPlaying();}
  };
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['style']});
  new MutationObserver(sync).observe(panel,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(sync).observe(art,{childList:true});
  new MutationObserver(sync).observe(document.body,{attributes:true,attributeFilter:['class','data-anim-mode']});
  document.addEventListener('visibilitychange',sync);
  reduced.addEventListener('change',sync);
})();
