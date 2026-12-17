// Stable generated covers for missing artwork. Never send track metadata elsewhere.
function fallbackCover(key) {
  let hash=0;
  for (const char of String(key)) hash=(hash*31+char.charCodeAt(0))|0;
  const h=Math.abs(hash)%360;
  const bands=Array.from({length:15},(_,i)=>
    `<circle cx="${20+h%65}" cy="94" r="${12+i*6}" stroke-opacity="${1-i*.05}"/>`).join('');
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="hsl(${h},75%,65%)"/>
    <stop offset="1" stop-color="hsl(${(h+70)%360},80%,25%)"/></linearGradient></defs>
    <rect width="100" height="100" fill="url(#a)"/><g fill="none" stroke="white" stroke-width="2">${bands}</g></svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
document.addEventListener('error',event=>{
  const image=event.target;
  if (!(image instanceof HTMLImageElement) || image.src.startsWith('data:image/svg+xml,')) return;
  image.src=fallbackCover(image.src);
},true);
