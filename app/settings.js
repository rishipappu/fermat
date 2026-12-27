/* The settings window: API key and model. */
const Settings = (() => {
  const $ = (id) => document.getElementById(id);
  const api = { open, onchange: null };

  function note(text, bad = false) {
    $('keynote').textContent = text;
    $('keynote').classList.toggle('bad', bad);
  }

  function draw() {
    const s = AI.status();
    $('key').value = '';
    $('key').placeholder = s.ready ? 'Saved key ending in ' + s.ending : 'sk-ant-...';
    $('keydel').hidden = !s.ready;
    $('model').innerHTML = '';
    for (const m of s.models) $('model').add(new Option(m.name, m.id, false, m.id === s.model));
  }

  async function open() {
    await AI.refresh();
    draw();
    note('');
    if (!$('settings').open) $('settings').showModal();
    $('key').focus();
  }

  async function saveKey() {
    const key = $('key').value.trim();
    if (!key) return note('Paste your API key first.', true);
    $('keysave').disabled = true;
    note('Checking the key…');
    const result = await Fermat.ai.setKey(key);
    $('keysave').disabled = false;
    if (result.error) return note(result.error, true);
    await AI.refresh();
    draw();
    note(
      result.remembered
        ? 'Your key works and is saved.'
        : 'Your key works. This computer cannot encrypt it, so you will need to add it again next time.',
    );
    api.onchange?.();
  }

  $('keysave').onclick = saveKey;
  $('key').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    saveKey();
  });
  $('keydel').onclick = async () => {
    await Fermat.ai.clearKey();
    await AI.refresh();
    draw();
    note('Your key was removed from this computer.');
    api.onchange?.();
  };
  $('keyget').onclick = () => Fermat.openKeyPage();
  $('model').addEventListener('change', () => Fermat.ai.setModel($('model').value).then(AI.refresh));

  AI.refresh().then(() => api.onchange?.());
  return api;
})();
