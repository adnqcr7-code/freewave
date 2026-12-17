/* Designer 1 concept: hero + CD disc carousel */
(function(){
  const feat=CATALOG.find(t=>t.title==='Moonlight')||CATALOG[0];
  const hero=document.getElementById('heroSection');
  if(hero&&feat){
    hero.innerHTML=`
      <img class="hero-bg" src="assets/moonlight.webp" alt="">
      <div class="hero-in">
        <div class="hero-kicker">Featured track</div>
        <h1>${feat.title}</h1>
        <p>by ${feat.artist}</p>
        <div class="hero-cta">
          <button class="hero-play" id="heroPlay"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/></svg>Play now</button>
          <button class="hero-ghost" id="heroRadio">More like this</button>
        </div>
      </div>`;
    document.getElementById('heroPlay').onclick=()=>playList([feat,...CATALOG.filter(t=>t!==feat).slice(0,24)],0);
    document.getElementById('heroRadio').onclick=()=>{playList([feat],0);setTimeout(()=>{try{radioNext()}catch(e){}},600)};
  }
  const picks=['Timeless','Starboy',"God's Plan",'Blinding Lights','Him & I','Falling Down','Say So','Die For You','Circles','Lucid Dreams'];
  const discs=picks.map(n=>CATALOG.find(t=>t.title===n)).filter(Boolean);
  const row=document.getElementById('discRow'), meta=document.getElementById('discMeta');
  if(row&&discs.length){
    row.innerHTML=discs.map((t,i)=>`<button class="disc${i===0?' sel':''}" data-i="${i}" aria-label="${t.title} by ${t.artist}"><img src="${t.art}" alt="" loading="lazy"><span class="hole"></span></button>`).join('');
    const show=t=>{meta.innerHTML=`<b>${t.title}</b><span>${t.artist}</span>`};
    show(discs[0]);
    row.addEventListener('click',e=>{
      const d=e.target.closest('.disc'); if(!d)return;
      row.querySelectorAll('.disc').forEach(x=>x.classList.remove('sel'));
      d.classList.add('sel');
      const t=discs[+d.dataset.i]; show(t);
      playList(discs,+d.dataset.i);
    });
    row.addEventListener('mouseover',e=>{
      const d=e.target.closest('.disc'); if(d)show(discs[+d.dataset.i]);
    });
  }
})();

renderCards($('#newTracks'),NEW_TRACKS.slice(0,9),'arrivals');
$('#seeArrivals').onclick=()=>{
  showView('library');
  browseGenre='new';
  browseShown=40;
  renderBrowse();
  $('#browseCount').closest('section').scrollIntoView({block:'start'});
};
