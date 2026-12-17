// Portable appearance settings only. Account and listening preferences stay local.
const appearance = (() => {
  const byId = id => document.getElementById(id);
  const choices = {
    layout:['full','focus'], covers:['normal','small','large'],
    wallpaper:['auto','ocean','palms','alpine','neon'],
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

  function restore(settings) {
    const validSections = list => Array.isArray(list) && new Set(list).size === list.length &&
      list.every(id => HOME_SECTIONS.some(([key]) => id === key));
    const inRange = (value,max) => Number.isInteger(value) && value >= 0 && value <= max;
    if (!settings || Object.entries(choices).some(([key,values]) => !values.includes(settings[key])) ||
        !inRange(settings.radius,28) || !inRange(settings.blur,80) ||
        typeof settings.accent !== 'string' || !/^#[a-f0-9]{6}$/i.test(settings.accent) ||
        !validSections(settings.hidden) || !validSections(settings.sectionOrder)) {
      status('Invalid setup. Your current settings are unchanged.');
      return;
    }
    for (const key of Object.keys(snapshot())) prefs[key] = settings[key];
    applyPrefs(true);
    renderCustomize();
    status('Setup applied.');
  }

  function apply(p) {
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
    link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot(),null,2)],{type:'application/json'}));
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
  return {apply,render};
})();
