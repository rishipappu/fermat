/* The settings window: which service answers, its API key and its model. */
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
    for (const c of document.getElementsByName('hl')) c.checked = c.value === Highlight.now();
    $('service').value = s.id;
    $('keylabel').textContent = `${s.name} API key`;
    $('key').value = '';
    $('key').placeholder = s.ready ? 'Saved key ending in ' + s.ending : 'Paste your key';
    $('keydel').hidden = !s.ready;
    for (const tip of document.querySelectorAll('#settings [data-for]')) tip.hidden = tip.dataset.for !== s.id;
    $('model').innerHTML = '';
    for (const m of s.models) $('model').add(new Option(m.name, m.id, false, m.id === s.model));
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
    $(AI.current().ready ? 'look' : 'key').focus({ preventScroll: true });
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
  $('hls').addEventListener('change', (e) => Highlight.set(e.target.value));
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
    await Fermat.ai.clearKey(AI.current().id);
    await refresh();
    note('Your key was removed from this computer.');
  };
  for (const b of document.querySelectorAll('#settings .keyget')) b.onclick = () => Fermat.openKeyPage(AI.current().id);
  $('model').addEventListener('change', () => Fermat.ai.setModel(AI.current().id, $('model').value).then(AI.refresh));

  AI.refresh().then(() => api.onchange?.());
  return api;
})();
