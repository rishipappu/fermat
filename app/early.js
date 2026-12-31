/* Runs before the page is drawn, so the chosen font and colors do not flash. */
/* the text of the app, with values in place of {names}. The values must be escaped where the text becomes HTML */
const tr = (text, values = {}) => text.replace(/\{(\w+)\}/g, (all, name) => values[name] ?? all);
/* store: settings and notes, kept as files by the main process */
const store = {
  cache: Fermat.store.load(),
  get(key) {
    return this.cache[key] ?? null;
  },
  set(key, value) {
    this.cache[key] = value;
    Fermat.store.set(key, JSON.stringify(value));
  },
};
document.documentElement.dataset.font = store.get('font') === 'serif' ? 'serif' : 'sans';

/* the other choices in the settings, which the Reader and the Lab share */
const Prefs = (() => {
  const USUAL = {
    help: 'short', // or 'detailed'
    calm: false, // no animations
    text: 1, // the size of everything but the pages of a book
    zoom: 0, // of a book that is opened. 0 keeps the last one
    dim: false, // a darker page in dark mode
    reopen: false, // the last book, when the Reader starts
    tool: '', // of a new tab in the Lab. Nothing asks each time
    grid: true,
    labels: false,
    deg: false, // degrees instead of radians
    autosave: 15, // seconds
    name: '', // written in the labs that are saved here
    called: '', // what Fermat calls the reader. It is never sent
    display: 'borderless', // or 'windowed' or 'fullscreen'
    keys: {}, // the keyboard shortcuts that were changed
  };
  const kept = () => (store.get('prefs') && typeof store.get('prefs') === 'object' ? store.get('prefs') : {});
  const listeners = [];
  const get = (key) => (typeof kept()[key] === typeof USUAL[key] ? kept()[key] : USUAL[key]);
  function apply() {
    const root = document.documentElement;
    root.classList.toggle('calm', get('calm'));
    root.classList.toggle('dim', get('dim'));
    for (const run of listeners) run();
  }
  Fermat.onStored(({ key, value }) => {
    store.cache[key] = value;
    if (key === 'prefs') apply();
  });
  apply();
  return {
    get,
    set(key, value) {
      store.set('prefs', { ...kept(), [key]: value });
      apply();
    },
    onChange: (run) => listeners.push(run),
    calm: () => get('calm') || matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
})();

/* the keyboard shortcuts, written as in "CmdOrCtrl+Shift+T" */
const Keys = (() => {
  const mac = /Mac/.test(navigator.platform);
  const PLAIN = { Minus: '-', Equal: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Backquote: '`' };
  Object.assign(PLAIN, { BracketLeft: '[', BracketRight: ']', Backslash: '\\', Tab: 'Tab' });
  const now = (id) => Prefs.get('keys')[id] || Fermat.keys.find((k) => k.id === id).key;
  /* what was pressed, or nothing while only Ctrl, Alt or Shift is down */
  function pressed(e) {
    const letter = /^Key([A-Z])$/.exec(e.code)?.[1];
    const key = letter
      ? /^[a-z]$/i.test(e.key)
        ? e.key.toUpperCase()
        : letter
      : /^Digit(\d)$/.exec(e.code)?.[1] || PLAIN[e.code] || (/^F\d+$/.test(e.code) ? e.code : '');
    if (!key || (!mac && e.metaKey)) return '';
    const mods = mac ? [e.metaKey && 'CmdOrCtrl', e.ctrlKey && 'Ctrl'] : [e.ctrlKey && (key === 'Tab' ? 'Ctrl' : 'CmdOrCtrl')];
    return [...mods, e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
  }
  return {
    mac,
    now,
    pressed,
    match: (e, id) => pressed(e) === now(id),
    /* as it is printed on the keyboard */
    show: (key) =>
      mac
        ? key
            .replace('CmdOrCtrl', '⌘')
            .replace('Ctrl', '⌃')
            .replace('Alt', '⌥')
            .replace('Shift', '⇧')
            .replace(/\+(?=.)/g, '')
        : key.replace('CmdOrCtrl', 'Ctrl'),
  };
})();

/* the dot on the Settings buttons, once an update is ready */
function markSettings(u) {
  const ready = ['ready', 'install-failed'].includes(u.state);
  Topbar.news(ready ? `Version ${u.next} is ready` : '');
}

/* light or dark: follows the device until the reader picks one */
const Theme = {
  device: matchMedia('(prefers-color-scheme: dark)'),
  /* 'light', 'dark' or 'auto' */
  choice: () => (['light', 'dark'].includes(store.get('theme')) ? store.get('theme') : 'auto'),
  now: () => (Theme.choice() === 'auto' ? (Theme.device.matches ? 'dark' : 'light') : Theme.choice()),
  onchange: null,
  apply() {
    document.documentElement.dataset.mode = Theme.now();
    document.documentElement.style.setProperty('color-scheme', Theme.now(), 'important');
    Theme.onchange?.();
  },
  set(choice) {
    store.set('theme', choice);
    Theme.apply();
  },
};
Theme.device.addEventListener('change', Theme.apply);
Theme.apply();

/* the choices about looks, which the Reader and the Lab share */
const Look = {
  now: () => ({ look: Theme.choice(), colors: Colors.choice(), hl: store.get('highlight'), font: document.documentElement.dataset.font }),
  set({ look, colors, hl, font }) {
    if (look !== Theme.choice()) Theme.set(look);
    if (colors !== Colors.choice() && Object.hasOwn(Colors.NAMES, colors)) Colors.set(colors);
    if (hl && hl !== store.get('highlight')) Highlight.set(hl);
    if (font !== document.documentElement.dataset.font) {
      document.documentElement.dataset.font = font;
      store.set('font', font);
    }
  },
};

/* a message with Undo closes by itself after five seconds, but stays while the pointer rests on it */
const fade = (el) => {
  clearTimeout(el.timer);
  const end = () => {
    if (el.matches(':hover')) el.timer = setTimeout(end, 1500);
    else el.hidden = true;
  };
  el.timer = setTimeout(end, 5000);
};

/* the color of highlights in every book */
const Highlight = {
  COLORS: ['yellow', 'green', 'blue', 'pink'],
  COLORBLIND: ['sky', 'amber', 'bold', 'inverted'],
  now: () => ([...Highlight.COLORS, ...Highlight.COLORBLIND].includes(store.get('highlight')) ? store.get('highlight') : 'yellow'),
  /* the regular color, which is kept while a colorblind-friendly one is used instead */
  regular: () => [Highlight.now(), store.get('highlightregular')].find((c) => Highlight.COLORS.includes(c)) || 'yellow',
  apply: () => (document.documentElement.dataset.hl = Highlight.now()),
  set(color) {
    store.set('highlightregular', Highlight.regular());
    store.set('highlight', color);
    Highlight.apply();
  },
};
Highlight.apply();

/* the color theme */
const Colors = {
  NAMES: {
    burgundy: 'Burgundy',
    copper: 'Copper',
    olive: 'Olive',
    forest: 'Forest',
    teal: 'Teal',
    blue: 'Blue',
    violet: 'Violet',
    graphite: 'Graphite',
  },
  choice: () => (Object.hasOwn(Colors.NAMES, store.get('colors')) ? store.get('colors') : 'burgundy'),
  apply: () => (document.documentElement.dataset.colors = Colors.choice()),
  set(name) {
    store.set('colors', name);
    Colors.apply();
  },
};
Colors.apply();
