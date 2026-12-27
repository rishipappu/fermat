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
  COLORS: ['yellow', 'green', 'blue', 'pink', 'sky', 'amber', 'bold', 'inverted'],
  now: () => (Highlight.COLORS.includes(store.get('highlight')) ? store.get('highlight') : 'yellow'),
  apply: () => (document.documentElement.dataset.hl = Highlight.now()),
  set(color) {
    store.set('highlight', color);
    Highlight.apply();
  },
};
Highlight.apply();
