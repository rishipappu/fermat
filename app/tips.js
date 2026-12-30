/* Tooltips in the app's own style, for anything with a title. The title stays on the element until the tooltip
   shows, so assistive technology reads it as usual. A first line ending in a line break is set in bold. */
(() => {
  const tip = document.createElement('div');
  tip.id = 'tip';
  tip.role = 'tooltip';
  tip.popover = 'manual';
  document.body.append(tip);
  let on = null,
    text = '',
    timer;

  function show(el) {
    if (!el.isConnected || !el.title || document.querySelector('[role=menu]:popover-open')) return;
    hide();
    on = el;
    text = el.title;
    el.removeAttribute('title');
    /* a tooltip that only repeats the name is not read out twice */
    if (text !== (el.getAttribute('aria-label') || el.textContent.trim())) el.setAttribute('aria-describedby', 'tip');
    const [head, rest] = text.split('\n');
    tip.textContent = '';
    if (rest) {
      const b = document.createElement('b');
      b.textContent = head;
      tip.append(b, rest);
    } else tip.textContent = head;
    tip.showPopover();
    const r = el.getBoundingClientRect(),
      t = tip.getBoundingClientRect(),
      clamp = (v, most) => Math.max(8, Math.min(most - 8, v)),
      above = r.top - t.height - 7,
      below = r.bottom + 7,
      up = above > 8 && (el.classList.contains('fig') || below + t.height > innerHeight - 8);
    tip.style.left = clamp(r.left + r.width / 2 - t.width / 2, innerWidth - t.width) + 'px';
    tip.style.top = clamp(up ? above : below, innerHeight - t.height) + 'px';
  }
  function hide() {
    clearTimeout(timer);
    if (!on) return;
    tip.hidePopover();
    on.removeAttribute('aria-describedby');
    /* the page may have set a new one meanwhile */
    on.title ||= text;
    on = null;
  }
  const over = (e) => (e.target instanceof Element ? e.target.closest('[title]') : null);
  addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    /* the pointer can rest on the tooltip, or on what it describes */
    if (on && (tip.contains(e.target) || on.contains(e.target))) return clearTimeout(timer);
    clearTimeout(timer);
    const el = over(e);
    if (el && !e.buttons) timer = setTimeout(show, on ? 80 : 450, el);
    else timer = setTimeout(hide, 180);
  });
  document.documentElement.addEventListener('pointerleave', hide);
  /* focus that comes back from a menu or window that closed is not someone asking what the button is */
  let closed = -1e3;
  addEventListener('beforetoggle', (e) => e.newState === 'closed' && e.target !== tip && (closed = performance.now()), true);
  addEventListener('focusin', (e) => {
    const el = over(e);
    /* a closing menu gives the focus back while the next one opens, so wait for where it ends up */
    if (el?.matches(':focus-visible') && performance.now() - closed > 250) setTimeout(() => el === document.activeElement && show(el));
    else if (on && !on.contains(e.target)) hide();
  });
  addEventListener('focusout', hide);
  addEventListener('scroll', hide, true);
  addEventListener('pointerdown', hide, true);
  /* Escape closes the tooltip first, and only then what is behind it */
  addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !on) return;
      hide();
      e.stopImmediatePropagation();
      e.preventDefault();
    },
    true,
  );
})();
