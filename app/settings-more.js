/* The rest of the settings window: the choices in Prefs, what was used this month, shortcuts, privacy and backups. */
{
  const $ = (id) => document.getElementById(id);
  const win = $('settings');
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const whole = (n) => ({ n: n.toLocaleString(LANGUAGE) });
  const labsOf = (n) => tr.n('{n} lab', '{n} labs', n, whole(n));

  /* ---- the choices that are one field each ---- */
  const TOOLS = { '': tr('And asks what to do'), '2d': tr('A 2D model'), '3d': tr('A 3D model'), concept: tr('A concept to visualize') };
  Object.assign(TOOLS, { cases: tr('Small cases'), plan: tr('A whiteboard for a plan'), proof: tr('The proof editor') });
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
  const money = (n) => {
    const dollars = (x) => `$${x.toLocaleString(LANGUAGE, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    return n > 0 && n < 0.01 ? tr('less than {amount}', { amount: dollars(0.01) }) : tr('about {amount}', { amount: dollars(n) });
  };
  Settings.onshow.usage = () => {
    const list = AI.services().filter((s) => s.usage);
    $('used').innerHTML = list
      .map(({ id, name, usage: u }) => {
        const dollars = u.unit === 'dollars';
        const share = u.limit ? Math.min(100, Math.round((u[u.unit] / u.limit) * 100)) : 0;
        return `<div class="use"><h4>${name}</h4>
          <p>${u.questions || u.tokens ? `${tr.n('{n} question', '{n} questions', u.questions, whole(u.questions))}, ${tr.n('{n} token', '{n} tokens', u.tokens, whole(u.tokens))}${dollars ? `, ${money(u.dollars)}` : ''}` : tr('Nothing yet')}</p>
          ${u.limit ? `<progress max="100" value="${share}" aria-label="${tr('Share of your {name} limit', { name })}"></progress><p class="${u.over ? 'bad' : 'tip'}">${u.over ? tr('You have reached your limit. Fermat asks nothing more until next month, or until you raise it.') : tr('{share}% of your limit', { share })}</p>` : ''}
          <label for="lim-${id}">${dollars ? tr('Monthly limit in US dollars (optional)') : tr('Monthly limit in tokens (optional)')}</label
          ><input id="lim-${id}" data-limit="${id}" type="number" min="0" step="any" value="${u.limit ?? ''}" placeholder="${tr('No limit')}" /></div>`;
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
    const places = { Both: tr('Everywhere'), Reader: tr('In the Reader'), Lab: tr('In the Lab') };
    $('keyl').innerHTML = Object.entries(places)
      .map(
        ([where, title]) =>
          `<h3 class="lab">${title}</h3><ul>${Fermat.keys
            .filter((k) => k.where === where)
            .map(
              (k) =>
                `<li><span id="kn-${k.id}">${esc(k.name)}</span><button type="button" class="ghost" data-key="${k.id}" id="kb-${k.id}" aria-labelledby="kn-${k.id} kb-${k.id}">${waiting === k.id ? tr('Press the new keys') : `<kbd>${esc(Keys.show(Keys.now(k.id)))}</kbd>`}</button></li>`,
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
        return say(
          Keys.mac
            ? tr('Use Command, Option or a function key together with another key.')
            : tr('Use Ctrl, Alt or a function key together with another key.'),
          true,
        );
      if (TAKEN.test(key)) return say(tr('{x} is already used for something else. Try another one.', { x: Keys.show(key) }), true);
      const other = Fermat.keys.find(
        (k) => k !== mine && Keys.now(k.id) === key && (k.where === mine.where || k.where === 'Both' || mine.where === 'Both'),
      );
      if (other)
        return say(
          tr('{x} is the shortcut for “{name}”. Change that one first, or try another.', { x: Keys.show(key), name: other.name }),
          true,
        );
      const rest = { ...Prefs.get('keys') };
      delete rest[mine.id];
      Prefs.set('keys', key === mine.key ? rest : { ...rest, [mine.id]: key });
      say(tr('{name} is now {x}.', { name: mine.name, x: Keys.show(key) }));
      wait(null);
    },
    true,
  );
  $('keyr').onclick = () => {
    Prefs.set('keys', {});
    waiting = null;
    drawKeys();
    say(tr('Every shortcut is back to the usual one.'));
    $('keyl').querySelector('button').focus();
  };

  /* ---- privacy ---- */
  const showSent = async (yes) => {
    $('sentb').setAttribute('aria-expanded', yes);
    $('sentb').textContent = yes ? tr('Hide it') : tr('Show my last question as it was sent');
    $('sent').hidden = !yes;
    if (!yes) return;
    const last = await Fermat.ai.last();
    if (!last) return ($('sent').innerHTML = `<p class="tip">${tr('You have not asked anything since you opened Fermat.')}</p>`);
    const to = last.service === 'local' ? tr('the model on this computer') : `${AI.nameOf(last.service).company} (${last.model})`;
    $('sent').innerHTML =
      `<p class="tip">${tr('Sent to {service} at {time}.', { service: esc(to), time: new Date(last.at).toLocaleTimeString(LANGUAGE, { hour: 'numeric', minute: '2-digit' }) })}${last.images ? ` ${tr.n('It had {n} picture of the page with it.', 'It had {n} pictures of the page with it.', last.images)}` : ''} ${tr('Fermat forgets this when you close it.')}</p>` +
      `<pre tabindex="0" role="region" aria-label="${tr('What was sent')}">${esc(last.messages.map((m) => `${m.role === 'user' ? tr('You') : 'Fermat'}:\n${m.content}`).join('\n\n'))}</pre>`;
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
    $('wiped').textContent = tr('Clearing…');
    const { notes, labs, bad } = await App.clearChats();
    $('wiped').textContent = bad
      ? tr.n(
          '{n} lab could not be changed. The file may be open in another program.',
          '{n} labs could not be changed. The files may be open in another program.',
          bad,
        )
      : notes + labs
        ? tr('Cleared the chats in {notes} and {labs}.', { notes: tr.n('{n} note', '{n} notes', notes, whole(notes)), labs: labsOf(labs) })
        : tr('There were no saved chats.');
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
      tell(name ? tr('Saved as {name}.', { name }) : '');
    } catch (error) {
      console.error(error);
      tell(tr('The backup could not be saved. Check that there is enough space, or choose another folder.'), true);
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
    if (done.why) return tell(tr('That backup could not be restored. {why}', { why: done.why }), true);
    sessionStorage.setItem(
      'restored',
      [
        done.labs ? tr('Your backup is restored, with {labs}.', { labs: labsOf(done.labs) }) : tr('Your backup is restored.'),
        done.bad.length && tr.n('{n} lab could not be added.', '{n} labs could not be added.', done.bad.length),
      ]
        .filter(Boolean)
        .join(' '),
    );
    location.reload();
  };
}
