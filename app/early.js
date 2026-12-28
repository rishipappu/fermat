/* Runs before the page is drawn, so the chosen font and colors do not flash. */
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
