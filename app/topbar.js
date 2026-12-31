/* The right end of every top bar, in the Reader and the Lab. One button opens a menu with what is needed now and then: the font,
   dark mode, the connection, the tutorial and the settings. Beside it are the window's own buttons, for when it has no title bar.
   What the menu does is set by the page (base.js in the Lab, app.js in the Reader). */
const Topbar = (() => {
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const SLIDERS = '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/>';
  const MOON = '<path d="M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z"/>';
  const HELP =
    '<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.600 2.300c-.8.400-1.100.900-1.100 1.700M12 16.700v.100"/>';
  const SAY = '<path d="M5 5h14v11H10l-5 4z"/>';
  const own = (name, d, title) =>
    `<button class="wb ${name}" title="${title}" aria-label="${title}"><svg viewBox="0 0 12 12" aria-hidden="true">${d}</svg></button>`;
  const WINDOW =
    own('min', '<path d="M1.500 6h9"/>', tr('Minimize')) +
    own(
      'max',
      '<rect class="big" x="1.500" y="1.500" width="9" height="9" rx="1"/><path class="small" d="M3.500 3.500V2.500a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1"/><rect class="small" x="1.500" y="3.500" width="7" height="7" rx="1"/>',
      tr('Maximize'),
    ) +
    own('quit', '<path d="M1.800 1.800l8.400 8.400M10.200 1.800l-8.400 8.400"/>', tr('Close Fermat'));
  const tools = [...document.querySelectorAll('.tools')];
  for (const t of tools)
    t.innerHTML =
      ('menu' in t.dataset ? `<button class="more" aria-haspopup="menu" aria-expanded="false">${icon(SLIDERS)}<i></i></button>` : '') +
      `<span class="wbs">${WINDOW}</span>`;

  const more = document.createElement('div');
  more.id = 'more';
  more.popover = 'auto';
  more.setAttribute('role', 'menu');
  more.setAttribute('aria-label', tr('Settings and more'));
  const row = (id, name, pic, words, role = 'menuitem', end = '') =>
    `<button id="${id}" class="${name}" role="${role}" tabindex="-1"><span class="pic">${pic}</span><span class="say">${words}</span>${end}</button>`;
  more.innerHTML =
    row('aa', 'aa', 'Aa', tr('Serif font'), 'menuitemcheckbox', '<span class="sw"></span>') +
    row('th', 'th', icon(MOON), tr('Dark mode'), 'menuitemcheckbox', '<span class="sw"></span>') +
    row('net', 'net', '<i></i>', tr('Online'), 'menuitem', '<small></small>') +
    '<hr>' +
    row('tutb', 'tut', icon(HELP), tr('Learn Fermat')) +
    row('fbb', 'say0', icon(SAY), tr('Send feedback')) +
    row('set', 'set', icon(SLIDERS), tr('Settings'), 'menuitem', '<small></small>');
  document.body.append(more);
  const $ = (id) => more.querySelector('#' + id);
  /* a copy that cannot send any does not offer it */
  $('fbb').hidden = true;
  Fermat.share.status().then((s) => ($('fbb').hidden = !s.offered));
  const triggers = tools.map((t) => t.querySelector('.more')).filter(Boolean);

  /* a press on the button of the open menu closes it, and does not open it again */
  let shut = 0,
    down = 0,
    by = null;
  for (const b of triggers) {
    b.addEventListener('pointerdown', (e) => (down = e.timeStamp));
    b.onclick = (e) => {
      if (e.detail && by === b && shut >= down) return;
      by = b;
      more.showPopover();
      const r = b.getBoundingClientRect();
      more.style.top = r.bottom + 6 + 'px';
      more.style.left = Math.max(8, Math.min(r.right, innerWidth - 8) - more.offsetWidth) + 'px';
      more.querySelector('button').focus({ focusVisible: !e.detail });
    };
  }
  more.addEventListener('beforetoggle', (e) => {
    const open = e.newState === 'open';
    if (!open) shut = performance.now();
    by?.setAttribute('aria-expanded', open);
  });
  /* the choices stay in sight while they are tried out, and the others open something else */
  more.addEventListener('click', (e) => e.target.closest('#tutb, #fbb, #set') && more.hidePopover(), true);
  more.addEventListener('keydown', (e) => {
    const l = [...more.querySelectorAll('button:enabled:not([hidden])')],
      at = l.indexOf(document.activeElement),
      to = { ArrowDown: at + 1, ArrowUp: at - 1 + l.length, Home: 0, End: l.length - 1 }[e.key];
    if (to !== undefined) (e.preventDefault(), l[to % l.length].focus());
    else if (e.key === 'Tab') more.hidePopover();
  });
  addEventListener('resize', () => more.hidePopover());

  let line = tr('Online'),
    fresh = '';
  const label = () => {
    for (const b of triggers) {
      b.title = tr('Settings and more\n{x}', { x: [line, fresh].filter(Boolean).join('. ') });
      b.setAttribute('aria-label', tr('Settings and more. {x}', { x: [line, fresh].filter(Boolean).join('. ') }));
    }
  };
  const look = () => {
    const { font, mode } = document.documentElement.dataset;
    $('aa').setAttribute('aria-checked', font === 'serif');
    $('th').setAttribute('aria-checked', mode === 'dark');
  };
  new MutationObserver(look).observe(document.documentElement, { attributeFilter: ['data-font', 'data-mode'] });
  const keys = () => ($('set').lastElementChild.textContent = Keys.show(Keys.now('settings')));
  Prefs.onChange(keys);
  keys();
  look();
  label();

  /* '' or 'maximized' or 'fullscreen' */
  function state(now) {
    document.documentElement.classList.toggle('filled', !!now);
    const t = { maximized: tr('Restore'), fullscreen: tr('Leave fullscreen') }[now] || tr('Maximize');
    for (const b of document.querySelectorAll('.wb.max')) {
      b.title = t;
      b.setAttribute('aria-label', t);
    }
  }
  for (const what of ['min', 'max'])
    for (const b of document.querySelectorAll('.wb.' + what)) b.onclick = () => Fermat.window.act(what === 'min' ? 'minimize' : 'maximize');
  /* only the page around the Reader hears from the window, so it tells the Reader */
  let last = '';
  if (parent === window)
    Fermat.window.onState((now) => (state((last = now)), document.getElementById('rd')?.contentWindow?.Topbar?.state(now)));
  /* Topbar is a constant of the page, which another page cannot see by itself */
  return (globalThis.Topbar = {
    state,
    now: () => last,
    /* the connection, more about it, and whether a press changes it */
    net(words, can, works = false) {
      line = words;
      $('net').disabled = !works;
      $('net').querySelector('.say').textContent = words;
      $('net').lastElementChild.textContent = can;
      label();
    },
    /* a new version is ready */
    news(words) {
      fresh = words;
      for (const b of [$('set'), ...triggers]) b.classList.toggle('new', !!words);
      $('set').querySelector('.say').textContent = words ? tr('Settings, new version') : tr('Settings');
      label();
    },
  });
})();
if (parent !== window) Topbar.state(parent.Topbar.now());
