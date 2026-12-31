/* The Reader's side of the links to the Lab. The Lab is the page around this one, and the two talk with messages. */
const LabLink = (() => {
  const up = (k, more = {}) => parent.postMessage({ fermat: 'reader', k, ...more }, location.origin);
  const waiting = new Map();
  let n = 0;
  const askFor = (k, more) =>
    new Promise((ok) => {
      const id = ++n;
      waiting.set(id, ok);
      up(k, { id, ...more });
    });
  let find = null;
  let findId = 0;
  let command = null;
  const api = {
    onChange: null,
    goTo: null,
    list: () => askFor('labs'),
    make: (o) => askFor('newlab', o),
    open: (id) => up('openlab', { lab: id }),
    back: () => up('back'),
    learn: () => up('learn'),
    onBehind: null,
    settings: (part) => up('settings', { part }),
    feedback: () => up('feedback'),
    onFind: (f) => (find = f),
    /* commands from the menu reach the page around this one first */
    onCommand: (f) => (command = f),
    progress: (text) => up('progress', { id: findId, text }),
    ready,
  };

  let known = '';
  const run = {
    look(m) {
      if (m.font !== document.documentElement.dataset.font) document.querySelector('.aa').click();
      Look.set(m);
      known = JSON.stringify(Look.now());
    },
    answer: (m) => (waiting.get(m.id)?.(m.value), waiting.delete(m.id)),
    changed() {
      api.onChange?.();
      AI.refresh().then(() => Settings.onchange?.());
    },
    async find(m) {
      findId = m.id;
      let count = 0;
      try {
        await Lib.ready();
        count = document.querySelector('#hello[open]') ? 0 : await find(m);
      } catch (error) {
        console.warn(error);
      }
      up('found', { id: m.id, count });
    },
    reopen: () => Lib.ready().then(() => api.reopen?.()),
    goto: (m) => Lib.ready().then(() => api.goTo?.(m)),
    library: () => document.getElementById('app').hidden || document.getElementById('lbar').click(),
    add: () => Lib.add(),
    behind: (m) => api.onBehind?.(m.title),
    books: () => Lib.reload(),
    clearchats: (m) => up('found', { id: m.id, count: api.clear?.() }),
    command: (m) => document.querySelector('dialog[open]') || command?.(m.name),
    undialog: () => document.querySelectorAll('dialog[open]:not(#hello)').forEach((d) => d.close()),
  };
  addEventListener('message', (e) => {
    if (e.source === parent && e.origin === location.origin && e.data?.fermat === 'lab' && Object.hasOwn(run, e.data.k))
      run[e.data.k](e.data);
  });

  /* called once the Reader is running */
  function ready() {
    const $ = (id) => document.getElementById(id);
    /* what came from the page around is not sent back, or two quick changes would go round in circles */
    new MutationObserver(() => {
      const now = JSON.stringify(Look.now());
      if (now !== known) ((known = now), up('look', Look.now()));
    }).observe(document.documentElement, {
      attributeFilter: ['data-mode', 'data-colors', 'data-font', 'data-hl'],
    });
    let was = '';
    const tell = () => {
      const { left, width, height } = $('bk').getBoundingClientRect(),
        now = {
          full: !$('app').hidden || !$('np').hidden,
          veil: !!document.querySelector('dialog[open]'),
          hold: { left, width, height: width && height ? $('bar').offsetHeight : 0 },
        };
      if (JSON.stringify(now) !== was) up('place', now);
      was = JSON.stringify(now);
    };
    const watch = new MutationObserver(tell);
    for (const el of [$('app'), $('np'), ...document.querySelectorAll('dialog')])
      watch.observe(el, { attributeFilter: ['hidden', 'open'] });
    AI.refresh().then(() => Settings.onchange?.());
    Fermat.updates.onStatus(markSettings);
    Fermat.updates.status().then(markSettings);
    new ResizeObserver(tell).observe($('bk'));
    up('ready');
    tell();
  }
  return api;
})();
/* the settings window belongs to the page around this one */
const Settings = { open: (part) => LabLink.settings(part), onchange: null };
Fermat.ai.onStatus((status) => {
  const before = AI.current();
  AI.update(status);
  const now = AI.current();
  Local.draw();
  if (now.id !== before.id || now.ready !== before.ready || now.state !== before.state) Settings.onchange?.();
});
