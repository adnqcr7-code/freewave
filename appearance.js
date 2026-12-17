// Portable appearance settings only. Account and listening preferences stay local.
const appearance = (() => {
  const byId = id => document.getElementById(id);
  const choices = {
    layout:['full','focus'], covers:['normal','small','large'],
    wallpaper:['local','auto','ocean','palms','alpine','neon'],
    theme:['dark','light','frosted','retro'], font:['inter','mono','pixel','serif'],
    fontScope:['all','headings'], density:['compact','comfortable','cozy'],
    playerStyle:['classic','glass','vinyl'], npStyle:['vinyl','art','glass'],
    anim:['on','off','reduced']
  };
  const controls = ['layout','covers','wallpaper','blur'];
  const status = message => byId('lookStatus').textContent = message;
  const saved = () => store.get('fw_looks',[]);
  const snapshot = () => Object.fromEntries([...Object.keys(choices),'radius','blur','accent','hidden','sectionOrder']
    .map(key => [key,Array.isArray(prefs[key]) ? [...prefs[key]] : prefs[key]]));

  function isValid(settings) {
    const validSections = list => Array.isArray(list) && new Set(list).size === list.length &&
      list.every(id => HOME_SECTIONS.some(([key]) => id === key));
    const inRange = (value,max) => Number.isInteger(value) && value >= 0 && value <= max;
    if (!settings || Object.entries(choices).some(([key,values]) => !values.includes(settings[key])) ||
        !inRange(settings.radius,28) || !inRange(settings.blur,80) ||
        typeof settings.accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(settings.accent) ||
        !validSections(settings.hidden) || !validSections(settings.sectionOrder)) return false;
    return true;
  }

  function restore(settings) {
    if (!isValid(settings)) {
      status('Invalid setup. Your current settings are unchanged.');
      return;
    }
    for (const key of Object.keys(snapshot())) prefs[key] = settings[key];
    if (prefs.wallpaper === 'local' && !store.get('fw_wall','')) prefs.wallpaper = 'auto';
    applyPrefs(true);
    renderCustomize();
    status('Setup applied.');
    return true;
  }

  function apply(p) {
    updateWallpaper();
    document.body.dataset.layout = p.layout;
    document.body.dataset.covers = p.covers;
    document.body.dataset.wallpaper = p.wallpaper;
    document.body.style.setProperty('--wall-blur', p.blur + 'px');
    byId('blurValue').textContent = p.blur + 'px';
  }

  function render() {
    for (const key of controls) byId(key).value = prefs[key];
    const list = byId('lookList');
    list.replaceChildren();
    saved().forEach(({name,settings},index) => {
      const row = document.createElement('div');
      row.className = 'lookRow';
      const load = document.createElement('button');
      load.textContent = name;
      load.onclick = () => restore(settings);
      const remove = document.createElement('button');
      remove.textContent = '×';
      remove.setAttribute('aria-label','Delete '+name);
      remove.onclick = () => {
        if (!confirm('Delete setup “'+name+'”?')) return;
        store.set('fw_looks',saved().filter((_,i) => i !== index));
        render();
        status('Setup removed.');
      };
      row.append(load,remove);
      list.append(row);
    });
  }

  for (const key of controls) {
    byId(key).oninput = e => {
      prefs[key] = key === 'blur' ? e.target.valueAsNumber : e.target.value;
      if (key === "wallpaper" || key === "blur") prefs.theme = 'frosted';
      applyPrefs(true);
      if (key !== 'blur') renderCustomize();
      status('');
    };
  }
  byId('blur').onchange = () => renderCustomize();
  byId('saveLook').onclick = () => {
    const name = byId('lookName').value.trim();
    if (!name) return status('Enter a setup name first.');
    const other = saved().filter(item => item.name !== name);
    if (other.length !== saved().length && !confirm('Replace setup “'+name+'”?')) return;
    store.set('fw_looks',[{name,settings:snapshot()},...other]);
    byId('lookName').value = '';
    render();
    status('Saved on this device. Select the name to restore it.');
  };
  byId('exportLook').onclick = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(portable(),null,2)],{type:'application/json'}));
    link.download = 'freewave-setup.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),1000);
  };
  byId('importLook').onclick = () => byId('lookFile').click();
  byId('lookFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    if (file.size > 32768) return status('Setup files must be under 32 KB.');
    try { restore(JSON.parse(await file.text())); }
    catch { status('Could not read this setup file.'); }
  };

  // Only appearance fields are portable. The wallpaper stays in the device vault.
  const portable = () => {
    const settings = snapshot();
    if (settings.wallpaper === 'local') settings.wallpaper = 'auto';
    return settings;
  };
  const gallery = [
    ['Quiet', 'Minimal', 'moonlight.webp', {layout:'focus',theme:'dark',accent:'#d5e5ff',
      density:'compact',anim:'reduced',npStyle:'art',covers:'large',radius:12,playerStyle:'glass',
      hidden:['heroSection','discSection','daylistSection','topPicksSection','genreShelves','publishedSection']}],
    ['Orchid', 'Alpine', 'VPRjCeoBqrI.jpg', {wallpaper:'alpine',accent:'#f9c4ff',blur:18,
      npStyle:'glass',playerStyle:'glass',radius:25}],
    ['Mint', 'Minimal', 'MBdVXkSdhwU.jpg', {layout:'focus',wallpaper:'neon',accent:'#99ffaf',
      blur:28,font:'mono',radius:8,covers:'small',hidden:['discSection','quickGrid','topPicksSection','publishedSection']}],
    ['Sundown', 'Sunset', 'gdZLi9oWNZg.jpg', {wallpaper:'palms',accent:'#ffcf98',blur:12,
      radius:20,font:'serif',playerStyle:'vinyl',covers:'large'}],
  ];
  const editor = byId('lookEditor');
  editor.insertAdjacentHTML('afterbegin', `
    <div id="incomingLook" hidden>
      <h3>Shared setup</h3>
      <p></p>
      <div class="lookRow"><button id="applyIncoming">Apply setup</button><button id="skipIncoming">Dismiss</button></div>
    </div>
    <div class="gallery-head"><h3>Theme gallery</h3><button id="undoLook" hidden>Undo</button></div>
    <div id="lookGallery"></div>
    <div class="lookRow"><button id="copyLook">Copy setup link</button><button id="pasteLook">Open link</button></div>
    <input type="url" id="manualLook" readonly aria-label="Setup link" hidden>
    <output id="linkStatus" aria-live="polite"></output>
  `);
  byId('wallpaper').add(new Option('My photo','local'));
  byId('wallpaper').querySelector('[value=local]').disabled = true;
  editor.insertAdjacentHTML('beforeend', `
    <div class="lookRow">
      <button id="chooseWall">Choose photo</button><button id="removeWall" hidden>Remove photo</button>
      <input type="file" hidden id="wallFile" accept="image/png,image/jpeg,image/webp">
    </div>
    <small>One photo per device. Shared links and exports use playing artwork instead.</small>
    <output id="wallStatus" aria-live="polite"></output>
  `);

  let undoSettings;
  function applyWithUndo(settings) {
    const before = snapshot();
    if (restore(settings)) {
      undoSettings = before;
      byId('undoLook').hidden = false;
    }
  }
  byId('undoLook').onclick = () => {
    restore(undoSettings);
    byId('undoLook').hidden = true;
  };
  for (const [name,subtitle,image,options] of gallery) {
    const card = document.createElement('button');
    card.style.backgroundImage = `linear-gradient(0deg,#090912dd,transparent),url("assets/${image}")`;
    card.innerHTML = `<b>${name}</b><small>${subtitle}</small>`;
    card.onclick = () => {
      applyWithUndo({...CZ_DEFAULTS, ...options, anim:prefs.anim === 'on' ? options.anim || 'on' : prefs.anim});
      byId('linkStatus').textContent = name+' applied. Save a copy under My setups.';
    };
    byId('lookGallery').append(card);
  }

  const linkPrefix = '#theme=';
  function offerLink(link) {
    try {
      const hash = new URL(link,location.href).hash;
      if (!hash.startsWith(linkPrefix) || hash.length > 8192) throw Error();
      const settings = JSON.parse(atob(hash.slice(linkPrefix.length)));
      if (!isValid(settings) || settings.wallpaper === 'local') throw Error();
      const box = byId('incomingLook');
      box.querySelector('p').textContent = `${settings.theme} · ${settings.layout === 'focus' ? 'Focus' : 'Dashboard'} · ${settings.accent}`;
      box.querySelector('p').style.borderLeftColor = settings.accent;
      box.hidden = false;
      byId('applyIncoming').onclick = () => {
        applyWithUndo(settings);
        box.hidden = true;
        byId('linkStatus').textContent = 'Applied. Save a copy under My setups to keep it.';
      };
      byId('skipIncoming').onclick = () => { box.hidden = true; };
    } catch {
      byId('incomingLook').hidden = true;
      byId('linkStatus').textContent = 'This setup link is invalid or out of date.';
    }
  }
  function checkLink() {
    if (!location.hash.startsWith(linkPrefix)) return;
    offerLink(location.href);
    history.replaceState(history.state,'',location.pathname+location.search);
    renderCustomize();
    byId('customizePanel').classList.add('show');
    byId('customizePanel').scrollTop = 0;
  }
  addEventListener('hashchange',checkLink);
  addEventListener('DOMContentLoaded',checkLink);
  byId('pasteLook').onclick = () => {
    const link = prompt('Paste a shared Freewave setup link');
    if (link) offerLink(link);
  };
  byId('copyLook').onclick = async () => {
    const url = location.origin + location.pathname + linkPrefix + btoa(JSON.stringify(portable()));
    const field = byId('manualLook');
    field.hidden = true;
    try {
      await navigator.clipboard.writeText(url);
      byId('linkStatus').textContent = 'Link copied. Only your appearance settings are included.';
    } catch {
      field.hidden = false;
      field.value = url;
      field.select();
      byId('linkStatus').textContent = 'Copy this link to share your setup.';
    }
  };

  let previousPhoto;
  function updateWallpaper() {
    const photo = store.get('fw_wall', '');
    if (previousPhoto === photo) return;
    previousPhoto = photo;
    byId('removeWall').hidden = !photo;
    byId('wallpaper').querySelector('[value=local]').disabled = !photo;
    if (photo) document.body.style.setProperty('--local-wall', `url("${photo}")`);
    else document.body.style.removeProperty('--local-wall');
  }
  byId('chooseWall').onclick = () => byId('wallFile').click();
  byId('removeWall').onclick = () => {
    if (!confirm('Remove your wallpaper from this device?')) return;
    store.set('fw_wall','');
    if (prefs.wallpaper === 'local') prefs.wallpaper = 'auto';
    applyPrefs(true);
    renderCustomize();
    byId('wallStatus').textContent = 'Photo removed.';
  };
  byId('wallFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';
    const report = byId('wallStatus');
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 12*1024*1024) {
      report.textContent = 'Choose a JPEG, PNG or WebP image up to 12 MB.';
      return;
    }
    report.textContent = 'Preparing photo…';
    try {
      // Resize and strip photo metadata before saving to the encrypted vault.
      const image = await createImageBitmap(file);
      const scale = Math.min(1,1152/Math.max(image.width,image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(image.width*scale));
      canvas.height = Math.max(1,Math.round(image.height*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      image.close();
      let photo = canvas.toDataURL('image/jpeg',.78);
      if (photo.length > 260000) photo = canvas.toDataURL('image/jpeg',.45);
      if (photo.length > 260000) throw Error();
      const old = store.get('fw_wall','');
      store.set('fw_wall',photo);
      try { await encryptVault(); }
      catch (err) { store.set('fw_wall',old); throw err; }
      prefs.wallpaper = 'local';
      prefs.theme = 'frosted';
      applyPrefs(true);
      renderCustomize();
      report.textContent = 'Photo applied. Lower the blur to show more detail.';
    } catch {
      report.textContent = 'Unable to save that photo. Try a smaller image.';
    }
  };

  return {apply,render};
})();
