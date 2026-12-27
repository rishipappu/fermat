/* Runs before the page is drawn, so the chosen font does not flash. */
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
