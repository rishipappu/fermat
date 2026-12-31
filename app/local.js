/* The model on this computer: the box that offers it, shows its download and removes it.
   The chat column and the settings window each have one. */
const Local = (() => {
  const GB = (n) => (n / 1e9).toFixed(1);
  const PROBLEMS = {
    network: tr('The download stopped, because the connection was lost.'),
    disk: tr('There is not enough free space on this computer. Make some room, then try again.'),
    damaged: tr('Part of the download arrived damaged. It was thrown away, so please try again.'),
    missing: tr('The download is not available any more. Check for a new version of Fermat below, or use an API key.'),
  };
  /* the words and the button for each state */
  function words(s) {
    const size = tr('{x} GB', { x: GB(s.total) });
    const soFar = tr('{x} of {size}', { x: GB(s.done), size });
    switch (s.state) {
      case 'downloading':
        return { text: tr('Downloading… {soFar}. You can keep reading.', { soFar }), bar: true, button: tr('Pause'), run: Fermat.ai.pause };
      case 'checking':
        return { text: tr('Almost ready. Checking the download…'), bar: true };
      case 'paused':
        return { text: tr('The download is paused at {soFar}.', { soFar }), bar: true, button: tr('Continue'), run: Fermat.ai.download };
      case 'failed':
        return {
          text: PROBLEMS[s.problem] || tr('The download did not work.'),
          bad: true,
          button: tr('Try again'),
          run: Fermat.ai.download,
        };
      case 'ready':
        return { text: tr('Ready. It answers without the internet, and nothing you ask leaves this computer.') };
      default:
        return {
          text: tr(
            'Fermat can answer your questions on this computer. It is free and private, and needs no account. You only have to download it once ({size}).',
            { size },
          ),
          button: tr('Download ({size})', { size }),
          run: Fermat.ai.download,
        };
    }
  }

  function draw() {
    const s = AI.current();
    if (s.id !== 'local') return;
    for (const box of document.querySelectorAll('[data-local]')) {
      const { text, bar, bad, button, run } = words(s);
      /* the same elements are kept, so the button does not lose focus while the numbers change */
      if (!box.firstChild)
        box.innerHTML = `<p role="status"></p><progress aria-label="${tr('Download')}"></progress><button type="button" class="pri"></button>`;
      const [words1, progress, press] = box.children;
      if (words1.textContent !== text) words1.textContent = text;
      /* a screen reader hears each new state, not each new number */
      words1.setAttribute('aria-live', s.state === 'downloading' ? 'off' : 'polite');
      words1.classList.toggle('bad', !!bad);
      progress.hidden = !bar;
      progress.max = s.total || 1;
      progress.value = s.done || 0;
      press.hidden = !button;
      press.textContent = button || '';
      press.onclick = run || null;
    }
  }
  return { draw };
})();
