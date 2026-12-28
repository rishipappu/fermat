/* The settings window: what answers, its model, and its API key or download. */
const Settings = (() => {
  const $ = (id) => document.getElementById(id);
  const api = { open, onchange: null };

  function note(text, bad = false) {
    $('keynote').textContent = text;
    $('keynote').classList.toggle('bad', bad);
  }

  function draw() {
    const s = AI.current();
    $('look').value = Theme.choice();
    drawHighlight();
    $('service').value = s.id;
    const local = s.id === 'local';
    for (const id of ['keylabel', 'keyrow']) $(id).hidden = local;
    $('localbox').hidden = !local;
    Local.draw();
    $('keylabel').textContent = `${s.name} API key`;
    $('key').value = '';
    $('key').placeholder = s.ready ? 'Saved key ending in ' + s.ending : 'Paste your key';
    $('keydel').hidden = local ? !s.done || s.state === 'checking' : !s.ready;
    $('keydel').textContent = local ? 'Delete the download' : 'Remove key';
    for (const tip of document.querySelectorAll('#settings [data-for]')) tip.hidden = !tip.dataset.for.split(' ').includes(s.id);
    $('model').innerHTML = '';
    for (const m of s.models) $('model').add(new Option(m.name, m.id, false, m.id === s.model));
  }

  function drawHighlight() {
    const now = Highlight.now();
    const colorblind = Highlight.COLORBLIND.includes(now);
    $('hl').value = Highlight.regular();
    $('hlc').value = colorblind ? now : '';
    $('hlcn').hidden = !colorblind;
  }

  async function refresh() {
    await AI.refresh();
    draw();
    api.onchange?.();
  }

  async function open() {
    await AI.refresh();
    draw();
    note('');
    if (!$('settings').open) $('settings').showModal();
    if ($('bar').querySelector('.set.new')) $('upd').focus();
    else if (AI.current().ready) $('look').focus({ preventScroll: true });
    else (AI.current().id === 'local' ? $('localbox').querySelector('button') : $('key')).focus();
  }

  /* why a key was not saved */
  function problem(code) {
    const { company } = AI.current();
    switch (code) {
      case 'bad_format':
        return 'That does not look like an API key.';
      case 'bad_key':
        return `${company} did not accept this key. Check that you copied all of it.`;
      case 'network':
        return `Fermat could not reach ${company} to check the key. Check your connection, then try again.`;
      default:
        return 'The key could not be checked right now. Try again in a minute.';
    }
  }

  async function saveKey() {
    const key = $('key').value.trim();
    if (!key) return note('Paste your API key first.', true);
    $('keysave').disabled = $('service').disabled = true;
    note('Checking the key…');
    const result = await Fermat.ai.setKey(AI.current().id, key);
    $('keysave').disabled = $('service').disabled = false;
    if (result.error) return note(problem(result.error), true);
    await refresh();
    note(
      result.remembered
        ? 'Your key works and is saved.'
        : 'Your key works. This computer cannot encrypt it, so you will need to add it again next time.',
    );
  }

  $('look').addEventListener('change', () => Theme.set($('look').value));
  /* only one color is in use, so choosing in either list replaces what the other one chose */
  for (const id of ['hl', 'hlc'])
    $(id).addEventListener('change', () => {
      Highlight.set($(id).value || Highlight.regular());
      drawHighlight();
    });
  /* a click outside the window closes it, but not a drag that only starts or ends there, or a click that closes a list */
  const outside = (e) => {
    const box = $('settings').getBoundingClientRect();
    return e.target === $('settings') && (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
  };
  let pressed = false;
  $('settings').addEventListener('pointerdown', (e) => {
    const list = CSS.supports('selector(:open)') && $('settings').querySelector('select:open');
    pressed = outside(e) && !list;
  });
  $('settings').addEventListener('click', (e) => {
    if (pressed && outside(e)) $('settings').close();
    pressed = false;
  });
  $('service').addEventListener('change', async () => {
    note('');
    await Fermat.ai.setService($('service').value);
    await refresh();
  });
  $('keysave').onclick = saveKey;
  $('key').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    saveKey();
  });
  $('keydel').onclick = async () => {
    if (AI.current().id === 'local') {
      $('keydel').disabled = true;
      await Fermat.ai.remove();
      $('keydel').disabled = false;
      await refresh();
      return note('The download was deleted from this computer.');
    }
    await Fermat.ai.clearKey(AI.current().id);
    await refresh();
    note('Your key was removed from this computer.');
  };
  for (const b of document.querySelectorAll('#settings .keyget')) b.onclick = () => Fermat.openKeyPage(AI.current().id);
  $('model').addEventListener('change', async () => {
    await Fermat.ai.setModel(AI.current().id, $('model').value);
    note('');
    await refresh();
  });

  /* news about the download; everything else is only redrawn when the state changes, so nothing jumps while someone types */
  Fermat.ai.onStatus((status) => {
    const before = AI.current();
    AI.update(status);
    const now = AI.current();
    if (now.id !== 'local') return;
    Local.draw();
    if (now.state === before.state) return;
    if ($('settings').open) draw();
    api.onchange?.();
  });

  /* the version, and what is happening with updates */
  const UPDATE = {
    idle: () => 'Fermat looks for a new version once a week and updates itself.',
    current: () => 'You have the latest version. Fermat looks for a new one once a week.',
    checking: () => 'Checking for updates…',
    downloading: (u) => `Downloading version ${u.next}… ${u.percent}%`,
    ready: (u) => `Version ${u.next} is ready. Restart Fermat to use it.`,
    installing: (u) => `Installing version ${u.next}…`,
    'check-failed': () => 'Fermat could not check for updates. Check your connection, then try again.',
    'download-failed': (u) => `Version ${u.next} could not be downloaded. Check your connection, then try again.`,
    'install-failed': (u) => `Version ${u.next} could not be installed, so nothing has changed. You can try again.`,
    'wrong-place': (u) =>
      `Version ${u.next} is available. Fermat can only update itself from your Applications folder, so move it there first.`,
    unsupported: () => 'This copy of Fermat does not update itself.',
  };
  function drawUpdate(u) {
    const ready = ['ready', 'install-failed'].includes(u.state);
    $('ver').textContent = `Fermat ${u.version}`;
    $('updn').textContent = UPDATE[u.state](u);
    $('upd').textContent = ready ? 'Restart to update' : 'Check for updates';
    $('upd').disabled = ['checking', 'downloading', 'installing'].includes(u.state);
    $('upd').hidden = u.state === 'unsupported';
    $('upd').onclick = ready ? Fermat.updates.install : Fermat.updates.check;
    for (const b of document.querySelectorAll('.set')) {
      b.classList.toggle('new', ready);
      b.title = ready ? `Settings. Version ${u.next} is ready` : 'Settings';
      b.setAttribute('aria-label', b.title);
    }
  }
  Fermat.updates.onStatus(drawUpdate);
  Fermat.updates.status().then(drawUpdate);

  AI.refresh().then(() => api.onchange?.());
  return api;
})();
