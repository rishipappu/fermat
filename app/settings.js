/* The settings window: what answers, its model, and its API key or download. settings-more.js has the other parts. */
const Settings = (() => {
  const $ = (id) => document.getElementById(id);
  const api = { open, onchange: null, onshow: {} };

  function note(text, bad = false) {
    $('keynote').textContent = text;
    $('keynote').classList.toggle('bad', bad);
  }

  function draw() {
    const s = AI.current();
    $('look').value = Theme.choice();
    $('opens').value = ['reader', 'lab'].includes(store.get('opens')) ? store.get('opens') : 'last';
    $('themes').querySelector(`[value=${Colors.choice()}]`).checked = true;
    drawHighlight();
    if (!AI.offers('local')) $('service').querySelector('[value=local]')?.remove();
    $('service').value = s.id;
    const local = s.id === 'local';
    for (const id of ['keylabel', 'keyrow']) $(id).hidden = local;
    $('localbox').hidden = !local;
    Local.draw();
    $('keylabel').textContent = tr('{name} API key', { name: s.name });
    $('key').value = '';
    $('key').placeholder = s.ready ? tr('Saved key ending in {end}', { end: s.ending }) : tr('Paste your key');
    $('keydel').hidden = local ? !s.done || s.state === 'checking' : !s.ready;
    $('keydel').textContent = local ? tr('Delete the download') : tr('Remove key');
    for (const tip of document.querySelectorAll('#settings [data-for]')) tip.hidden = !tip.dataset.for.split(' ').includes(s.id);
    $('model').innerHTML = '';
    for (const m of s.models) $('model').add(new Option(tr(m.name), m.id, false, m.id === s.model));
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

  async function open(wanted) {
    await AI.refresh();
    draw();
    note('');
    drawGpu();
    if (!$('settings').open) $('settings').showModal();
    const part = wanted || ($('set').classList.contains('new') ? 'about' : AI.current().ready ? 'looks' : 'answers');
    show(part);
    const answers = AI.current().id === 'local' ? $('localbox').querySelector('button') : $('key');
    (part === 'answers' ? answers : part === 'about' ? $('upd') : $(part).querySelector('select, input, button'))?.focus();
  }

  /* one part of the settings at a time */
  function show(part) {
    for (const b of $('settings').querySelectorAll('[data-part]')) {
      b.setAttribute('aria-current', b.dataset.part === part);
      $(b.dataset.part).hidden = b.dataset.part !== part;
    }
    $('parts').scrollTop = 0;
    api.onshow[part]?.();
    $('settings').querySelector(`[data-part=${part}]`).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /* why a key was not saved */
  function problem(code) {
    const { company } = AI.current();
    switch (code) {
      case 'bad_format':
        return tr('That does not look like an API key.');
      case 'bad_key':
        return tr('{company} did not accept this key. Check that you copied all of it.', { company });
      case 'network':
        return tr('Fermat could not reach {company} to check the key. Check your connection, then try again.', { company });
      default:
        return tr('The key could not be checked right now. Try again in a minute.');
    }
  }

  async function saveKey() {
    const key = $('key').value.trim();
    if (!key) return note(tr('Paste your API key first.'), true);
    $('keysave').disabled = $('service').disabled = true;
    note(tr('Checking the key…'));
    const result = await Fermat.ai.setKey(AI.current().id, key);
    $('keysave').disabled = $('service').disabled = false;
    if (result.error) return note(problem(result.error), true);
    await refresh();
    note(
      result.remembered
        ? tr('Your key works and is saved.')
        : tr('Your key works. This computer cannot encrypt it, so you will need to add it again next time.'),
    );
  }

  for (const b of $('settings').querySelectorAll('[data-go]')) b.onclick = () => show(b.dataset.go);
  $('settings').querySelector('nav').onclick = (e) => e.target.dataset.part && show(e.target.dataset.part);
  $('look').addEventListener('change', () => Theme.set($('look').value));
  $('opens').addEventListener('change', () => store.set('opens', $('opens').value));
  /* a small picture of the app in each theme, in light and in dark */
  const picture = (name, mode) =>
    `<span class="mini" data-colors="${name}" data-mode="${mode}"><i class="r"></i><i class="p"></i><i class="a"></i></span>`;
  $('themes').querySelector('div').innerHTML = Object.entries(Colors.NAMES)
    .map(
      ([id, name]) =>
        `<label class="theme"><input type="radio" name="theme" value="${id}"><span class="minis" aria-hidden="true">${picture(id, 'light')}${picture(id, 'dark')}</span><span>${name}</span></label>`,
    )
    .join('');
  $('themes').addEventListener('change', (e) => Colors.set(e.target.value));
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
      return note(tr('The download was deleted from this computer.'));
    }
    await Fermat.ai.clearKey(AI.current().id);
    await refresh();
    note(tr('Your key was removed from this computer.'));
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
    if (now.id !== before.id || now.ready !== before.ready) api.onchange?.();
    if (now.id !== 'local') return;
    Local.draw();
    if (now.state === before.state) return;
    if ($('settings').open) draw();
    api.onchange?.();
  });

  /* what draws the pages and the models */
  const drawGpu = () =>
    Gpu.ready.then((on) => {
      const name = Gpu.name();
      $('gpu').textContent = on
        ? name
          ? tr('Fermat found your graphics card ({name}) and draws pages and models with it.', { name })
          : tr('Fermat found your graphics card and draws pages and models with it.')
        : tr(
            'Fermat did not find a graphics card it can use, so your processor draws pages and models. Models get simpler while they move if that keeps them smooth.',
          );
    });
  /* the version, and what is happening with updates */
  const UPDATE = {
    idle: () => tr('Fermat looks for a new version once a week and updates itself.'),
    current: () => tr('You have the latest version. Fermat looks for a new one once a week.'),
    checking: () => tr('Checking for updates…'),
    downloading: (u) => tr('Downloading version {next}… {percent}%', { next: u.next, percent: u.percent }),
    ready: (u) => tr('Version {next} is ready. Restart Fermat to use it.', { next: u.next }),
    installing: (u) => tr('Installing version {next}…', { next: u.next }),
    'check-failed': () => tr('Fermat could not check for updates. Check your connection, then try again.'),
    'download-failed': (u) => tr('Version {next} could not be downloaded. Check your connection, then try again.', { next: u.next }),
    'install-failed': (u) => tr('Version {next} could not be installed, so nothing has changed. You can try again.', { next: u.next }),
    'wrong-place': (u) =>
      tr('Version {next} is available. Fermat can only update itself from your Applications folder, so move it there first.', {
        next: u.next,
      }),
    unsupported: () => tr('This copy of Fermat does not update itself.'),
  };
  function drawUpdate(u) {
    const ready = ['ready', 'install-failed'].includes(u.state);
    $('ver').textContent = tr('Fermat {version}', { version: u.version });
    $('updn').textContent = UPDATE[u.state](u);
    $('upd').textContent = ready ? tr('Restart to update') : tr('Check for updates');
    $('upd').disabled = ['checking', 'downloading', 'installing'].includes(u.state);
    $('upd').hidden = u.state === 'unsupported';
    $('upd').onclick = ready ? Fermat.updates.install : Fermat.updates.check;
    markSettings(u);
  }
  Fermat.updates.onStatus(drawUpdate);
  Fermat.updates.status().then(drawUpdate);

  AI.refresh().then(() => api.onchange?.());
  return api;
})();
