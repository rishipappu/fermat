/* The window that the Reader and the Lab share: its X button, and Escape on the start screen and the two menus. */
const Win = (() => {
  let used = 0;
  const busy = (e) =>
    !!document.querySelector('dialog[open], :popover-open, select:open') ||
    /* a name that is being typed, or a search that Escape clears */
    !!e.target.closest?.('form, [contenteditable]') ||
    (e.target.matches?.('input, textarea') && !!e.target.value);
  /* menu: whether the start screen or one of the two menus is what is on the screen */
  function start(menu) {
    for (const b of document.querySelectorAll('.quit')) b.onclick = () => Fermat.quit();
    let was = false;
    /* asked before anything else hears the key, because what it closes is gone afterwards */
    addEventListener('keydown', (e) => e.key === 'Escape' && (was = busy(e)), true);
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      /* a second Escape right after one that closed something was meant for the same thing */
      const early = e.timeStamp - used < 700;
      if (was || e.defaultPrevented) used = e.timeStamp;
      else if (!early && !e.repeat && !e.isComposing && menu()) Fermat.quit();
    });
  }
  /* without a title bar, the free parts of the top bar move the window */
  const bare = () => document.documentElement.classList.toggle('bare', Prefs.get('display') !== 'windowed');
  Prefs.onChange(bare);
  bare();
  return { start };
})();
