/* The rest of the settings window: the choices in Prefs, what was used this month, shortcuts, privacy and backups. */
{
  const $ = (id) => document.getElementById(id);
  const win = $('settings');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const count = (n, one) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

  /* ---- the choices that are one field each ---- */
  const TOOLS = { '': 'And asks what to do', '2d': 'A 2D model', '3d': 'A 3D model', concept: 'A concept to visualize' };
  Object.assign(TOOLS, { cases: 'Small cases', plan: 'A whiteboard for a plan', proof: 'The proof editor' });
  for (const [id, name] of Object.entries(TOOLS)) $('s-tool').add(new Option(name, id));
  const fields = win.querySelectorAll('[data-pref]');
  const draw = () => {
    for (const f of fields) {
      const now = Prefs.get(f.dataset.pref);
      if (f.type === 'checkbox') f.checked = now;
      else f.value = String(now);
    }
  };
  for (const f of fields)
    f.addEventListener('change', () => {
      const key = f.dataset.pref;
      const kind = typeof Prefs.get(key);
      Prefs.set(key, f.type === 'checkbox' ? f.checked : kind === 'number' ? +f.value : kind === 'boolean' ? f.value === 'true' : f.value);
    });
  Prefs.onChange(draw);
  draw();

  /* ---- what was used this month ---- */
  const money = (n) => (n > 0 && n < 0.01 ? 'less than $0.01' : `about $${n.toFixed(2)}`);
  Settings.onshow.usage = () => {
    const list = AI.services().filter((s) => s.usage);
    $('used').innerHTML = list
      .map(({ id, name, usage: u }) => {
        const dollars = u.unit === 'dollars';
        const share = u.limit ? Math.min(100, Math.round((u[u.unit] / u.limit) * 100)) : 0;
        return `<div class="use"><h4>${name}</h4>
          <p>${u.questions || u.tokens ? `${count(u.questions, 'question')}, ${count(u.tokens, 'token')}${dollars ? `, ${money(u.dollars)}` : ''}` : 'Nothing yet'}</p>
          ${u.limit ? `<progress max="100" value="${share}" aria-label="Share of your ${name} limit"></progress><p class="${u.over ? 'bad' : 'tip'}">${u.over ? 'You have reached your limit. Fermat asks nothing more until next month, or until you raise it.' : `${share}% of your limit`}</p>` : ''}
          <label for="lim-${id}">Monthly limit ${dollars ? 'in US dollars' : 'in tokens'} (optional)</label
          ><input id="lim-${id}" data-limit="${id}" type="number" min="0" step="any" value="${u.limit ?? ''}" placeholder="No limit" /></div>`;
      })
      .join('');
  };
  $('used').addEventListener('change', async (e) => {
    const id = e.target.dataset.limit;
    if (!id) return;
    const back = e.target.id;
    await Fermat.ai.setLimit(id, e.target.value === '' ? null : +e.target.value);
    await AI.refresh();
    Settings.onshow.usage();
    if (document.activeElement === document.body) $(back)?.focus();
  });
  /* an answer that just came in changes the numbers */
  Fermat.ai.onStatus(() => win.open && !$('usage').hidden && !$('used').contains(document.activeElement) && Settings.onshow.usage());

  /* ---- shortcuts ---- */
  /* these keep their meaning everywhere, and the Lab uses Ctrl+B and Ctrl+I in proofs */
  const TAKEN = /^(CmdOrCtrl\+(?:Shift\+)?[ACVXYZQBIHMR1-9]|Alt\+F4|F11|CmdOrCtrl\+Shift\+I)$/;
  let waiting = null;
  const drawKeys = () => {
    const places = { Both: 'Everywhere', Reader: 'In the Reader', Lab: 'In the Lab' };
    $('keyl').innerHTML = Object.entries(places)
      .map(
        ([where, title]) =>
          `<h3 class="lab">${title}</h3><ul>${Fermat.keys
            .filter((k) => k.where === where)
            .map(
              (k) =>
                `<li><span id="kn-${k.id}">${esc(k.name)}</span><button type="button" class="ghost" data-key="${k.id}" id="kb-${k.id}" aria-labelledby="kn-${k.id} kb-${k.id}">${waiting === k.id ? 'Press the new keys' : `<kbd>${esc(Keys.show(Keys.now(k.id)))}</kbd>`}</button></li>`,
            )
            .join('')}</ul>`,
      )
      .join('');
    $('keyr').hidden = !Object.keys(Prefs.get('keys')).length;
  };
  const wait = (id) => {
    waiting = id;
    drawKeys();
    const b = $('keyl').querySelector(`[data-key="${id ?? was}"]`);
    was = id ?? was;
    b?.focus();
  };
  let was = '';
  Settings.onshow.keys = () => {
    waiting = null;
    $('keyn').textContent = '';
    drawKeys();
  };
  $('keyl').onclick = (e) => {
    const b = e.target.closest('[data-key]');
    if (!b) return;
    $('keyn').textContent = '';
    wait(waiting === b.dataset.key ? null : b.dataset.key);
  };
  const say = (text, bad) => {
    $('keyn').textContent = text;
    $('keyn').classList.toggle('bad', !!bad);
  };
  win.addEventListener(
    'keydown',
    (e) => {
      if (!waiting) return;
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      /* Tab alone still moves on, so nobody gets stuck here */
      if (e.key === 'Tab' && !e.ctrlKey) return ((waiting = null), drawKeys());
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') return wait(null);
      const key = Keys.pressed(e);
      const mine = Fermat.keys.find((k) => k.id === waiting);
      if (!key || !/^F\d|CmdOrCtrl|Ctrl|Alt/.test(key))
        return say(`Use ${Keys.mac ? 'Command, Option' : 'Ctrl, Alt'} or a function key together with another key.`, true);
      if (TAKEN.test(key)) return say(`${Keys.show(key)} is already used for something else. Try another one.`, true);
      const other = Fermat.keys.find(
        (k) => k !== mine && Keys.now(k.id) === key && (k.where === mine.where || k.where === 'Both' || mine.where === 'Both'),
      );
      if (other) return say(`${Keys.show(key)} is the shortcut for “${other.name}”. Change that one first, or try another.`, true);
      const rest = { ...Prefs.get('keys') };
      delete rest[mine.id];
      Prefs.set('keys', key === mine.key ? rest : { ...rest, [mine.id]: key });
      say(`${mine.name} is now ${Keys.show(key)}.`);
      wait(null);
    },
    true,
  );
  $('keyr').onclick = () => {
    Prefs.set('keys', {});
    waiting = null;
    drawKeys();
    say('Every shortcut is back to the usual one.');
    $('keyl').querySelector('button').focus();
  };

  /* ---- privacy ---- */
  const showSent = async (yes) => {
    $('sentb').setAttribute('aria-expanded', yes);
    $('sentb').textContent = yes ? 'Hide it' : 'Show my last question as it was sent';
    $('sent').hidden = !yes;
    if (!yes) return;
    const last = await Fermat.ai.last();
    if (!last) return ($('sent').innerHTML = '<p class="tip">You have not asked anything since you opened Fermat.</p>');
    const to = last.service === 'local' ? 'the model on this computer' : `${AI.nameOf(last.service).company} (${last.model})`;
    $('sent').innerHTML =
      `<p class="tip">Sent to ${esc(to)} at ${new Date(last.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${last.images ? `, with ${count(last.images, 'picture')} of the page` : ''}. Fermat forgets this when you close it.</p>` +
      `<pre tabindex="0" role="region" aria-label="What was sent">${esc(last.messages.map((m) => `${m.role === 'user' ? 'You' : 'Fermat'}:\n${m.content}`).join('\n\n'))}</pre>`;
  };
  $('sentb').onclick = () => showSent($('sent').hidden);
  const sure = (yes) => {
    $('sure0').hidden = !yes;
    $('wipe').hidden = yes;
  };
  Settings.onshow.privacy = () => {
    showSent(false);
    sure(false);
    $('wiped').textContent = '';
  };
  $('wipe').onclick = () => {
    $('wiped').textContent = '';
    sure(true);
    $('wipen').focus();
  };
  $('wipen').onclick = () => {
    sure(false);
    $('wipe').focus();
  };
  $('wipey').onclick = async () => {
    sure(false);
    $('wipe').focus();
    $('wiped').textContent = 'Clearing…';
    const { notes, labs, bad } = await App.clearChats();
    $('wiped').textContent = bad
      ? `${count(bad, 'lab')} could not be changed. The files may be open in another program.`
      : notes + labs
        ? `Cleared the chats in ${count(notes, 'note')} and ${count(labs, 'lab')}.`
        : 'There were no saved chats.';
  };

  /* ---- backups ---- */
  const busy = (yes) => ($('bkup').disabled = $('bkin').disabled = yes);
  const tell = (text, bad) => {
    $('bkn').textContent = text;
    $('bkn').classList.toggle('bad', !!bad);
  };
  Settings.onshow.backup = () => tell('');
  $('bkup').onclick = async () => {
    busy(true);
    tell('');
    App.keep();
    try {
      const name = await Fermat.backup();
      tell(name ? `Saved as ${name}.` : '');
    } catch (error) {
      console.error(error);
      tell('The backup could not be saved. Check that there is enough space, or choose another folder.', true);
    }
    busy(false);
  };
  $('bkin').onclick = async () => {
    busy(true);
    tell('');
    App.keep();
    const done = await Fermat.restore();
    busy(false);
    if (!done) return;
    if (done.why) return tell(`That backup could not be restored. ${done.why}`, true);
    sessionStorage.setItem(
      'restored',
      `Your backup is restored${done.labs ? `, with ${count(done.labs, 'lab')}` : ''}.${done.bad.length ? ` ${count(done.bad.length, 'lab')} could not be added.` : ''}`,
    );
    location.reload();
  };
}
