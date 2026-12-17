/* ===== DESIGNER 2: Top picks cover-flow + pill waveform ===== */
(function(){
  const stage=document.getElementById('cfStage'); if(!stage)return;
  const seen=new Set(), picks=[];
  [...(typeof liked!=='undefined'?liked:[]),...rotation,...CATALOG].forEach(t=>{
    if(t&&t.art&&!seen.has(t.id)&&picks.length<9){seen.add(t.id);picks.push(t)}});
  let cur=Math.min(2,picks.length-1);
  stage.innerHTML=picks.map((t,i)=>`<button class="cf-card" data-i="${i}" aria-label="${esc(t.title)} by ${esc(t.artist)}">
    <img src="${esc(t.art)}" alt="" loading="${i<4?'eager':'lazy'}"><span class="cf-rank">${i+1}</span>
    <span class="cf-play"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.8v14.4c0 .9 1 1.5 1.8 1L20 13a1.2 1.2 0 0 0 0-2L8.8 3.8C8 3.3 7 3.9 7 4.8z"/></svg></span>
    <span class="cf-meta"><b>${esc(t.title)}</b><span>${esc(t.artist)}</span></span></button>`).join('');
  const dots=document.getElementById('cfDots');
  dots.innerHTML=picks.map(()=>'<i></i>').join('');
  const cards=[...stage.children];
  function layout(){
    const spread=innerWidth<760?118:158;
    cards.forEach((c,i)=>{
      const d=i-cur, ad=Math.abs(d);
      c.style.transform=`translateX(${d*spread}px) translateZ(${-ad*150}px) rotateY(${d===0?0:(d<0?42:-42)}deg) scale(${d===0?1:.92})`;
      c.style.opacity=ad>3?'0':String(1-ad*.22);
      c.style.zIndex=String(20-ad);
      c.style.pointerEvents=ad>3?'none':'auto';
      c.classList.toggle('center',d===0);
    });
    [...dots.children].forEach((d,i)=>d.classList.toggle('on',i===cur));
  }
  const go=n=>{cur=Math.max(0,Math.min(picks.length-1,n));layout()};
  document.getElementById('cfPrev').onclick=()=>go(cur-1);
  document.getElementById('cfNext').onclick=()=>go(cur+1);
  cards.forEach((c,i)=>c.onclick=()=>{ if(i===cur)playList(picks,i); else go(i); });
  let x0=null;
  const cf=document.getElementById('coverflow');
  cf.addEventListener('pointerdown',e=>{x0=e.clientX});
  cf.addEventListener('pointerup',e=>{ if(x0===null)return; const dx=e.clientX-x0; x0=null;
    if(Math.abs(dx)>42)go(cur+(dx<0?1:-1)); });
  addEventListener('resize',layout);
  layout();
})();
