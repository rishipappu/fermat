/* Choosing a problem and a part of it, in a small window under a button. It works like the selector over the document:
   arrows and a number for the problem, and a button for every part, however many there are. */
const Pick = (() => {
  const box = $('alist'),
    arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  let by,
    had,
    now,
    done,
    assigns,
    stale = false;
  const same = (a, b) => (a?.n || '') === (b?.n || '') && (a?.part || '') === (b?.part || '');
  function draw(focus, note = '') {
    const l = Doc.list,
      i = l.findIndex((p) => p.n === now.n),
      p = l[i],
      q = p?.parts.find((x) => x.n === now.part),
      num = Doc.found.numbered;
    const name = (Doc.label(now) || '').replace(/^(.{28}).{3,}$/, '$1…');
    box.innerHTML = `<div class="pr"><button class="ib" data-d="-1" aria-label="${tr('Previous problem')}" title="${tr('Previous problem')}" ${i <= 0 ? 'disabled' : ''}>${arrow('M15 5l-7 7 7 7')}</button>${
      num
        ? `<label class="pn"><span>${tr('Problem')}</span><input id="an0" autocomplete="off" inputmode="text" value="${esc(now.n)}" aria-label="${tr('Problem, out of {n}', { n: esc(l.at(-1).n) })}" title="${tr('Type a number, or a number and a part such as {example}', { example: esc(l[0].n) + 'b' })}"><span>/${esc(l.at(-1).n)}</span></label>`
        : `<select id="an1" aria-label="${tr('Problem')}">${l.map((x) => `<option value="${esc(x.n)}" ${x === p ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select>`
    }<button class="ib" data-d="1" aria-label="${tr('Next problem')}" title="${tr('Next problem')}" ${i === l.length - 1 ? 'disabled' : ''}>${arrow('M9 5l7 7-7 7')}</button></div>
      ${num ? `<b class="t">${esc(p.title)}</b>` : ''}${p.parts.length ? `<div class="ps" role="group" aria-label="${tr('Part')}"><button data-q="" aria-pressed="${!q}">${tr('Whole problem')}</button>${p.parts.map((x) => `<button data-q="${esc(x.n)}" aria-pressed="${x === q}" aria-label="${tr('Part {n}', { n: esc(x.n) })}">${esc(x.n)}</button>`).join('')}</div>` : ''}
      <p class="say" role="status">${note ? esc(note) : q || !num ? rich(Doc.brief((q || p).text.replace(/^\s*(?:\*\*)?(?:problem\s*)?(?:\(?\w{1,3}[).:]|#+)\s*/i, '')), true) : ''}</p>
      <div class="end">${had ? `<button class="gh" data-go>${tr('Show in the document')}</button>` : ''}${had || stale ? `<button class="gh" data-none>${tr('No problem')}</button>` : ''}<button class="pri" data-ok ${same(had, now) ? 'disabled' : ''}>${same(had, now) ? `${assigns ? tr('Assigned to {problem}', { problem: esc(name) }) : tr('Chosen: {problem}', { problem: esc(name) })}` : assigns ? tr('Assign {problem}', { problem: esc(name) }) : tr('Choose {problem}', { problem: esc(name) })}</button></div>`;
    if (focus) (box.querySelector(focus + ':enabled') || box.querySelector('#an0, #an1')).focus();
  }
  const go = (n, part = '') => {
    now = { n, part };
  };
  /* a typed problem, with or without its part */
  function typed(text) {
    const m = /^\s*([\d.]+)\s*\(?([a-z])?\)?\s*$/i.exec(text),
      p = m && Doc.list.find((x) => x.n === m[1]),
      part = (m?.[2] || '').toLowerCase();
    if (!p) return (draw('#an0', tr('There is no problem {n} in this document.', { n: text.trim() || '–' })), false);
    if (part && !p.parts.some((x) => x.n === part))
      return (go(p.n), draw('#an0', tr('Problem {n} has no part {part}.', { n: p.n, part })), false);
    if (p.n !== now.n || part) go(p.n, part);
    return true;
  }
  function finish(p) {
    box.hidePopover();
    done(p);
    (by.isConnected ? by : $(by.id))?.focus();
  }
  box.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.d) {
      const l = Doc.list,
        k = l.findIndex((p) => p.n === now.n) + +d.d;
      if (l[k]) go(l[k].n);
      return draw(`[data-d="${d.d}"]`);
    }
    if ('q' in d) return ((now.part = d.q), draw(`[data-q="${d.q}"]`));
    if ('go' in d) {
      box.hidePopover();
      App.reveal('doc');
      return Doc.select(had.n, had.part) || toast(tr('That problem is not in the document that is open.'));
    }
    if ('none' in d) return finish(null);
    finish({ ...now });
  };
  box.addEventListener('change', (e) => {
    if (e.target.id === 'an1') (go(e.target.value), draw('#an1'));
    if (e.target.id === 'an0' && box.matches(':popover-open') && e.target.isConnected && typed(e.target.value))
      draw(document.activeElement === e.target ? '#an0' : '');
  });
  box.addEventListener('focusin', (e) => e.target.id === 'an0' && e.target.select());
  box.onkeydown = (e) => {
    if (e.target.id === 'an0' && e.key === 'Enter') {
      e.preventDefault();
      const was = { ...now };
      if (typed(e.target.value)) same(was, now) || same(had, now) ? same(had, now) || finish({ ...now }) : draw('[data-ok]');
    }
    if (e.target.id === 'an0' && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      const l = Doc.list,
        k = l.findIndex((p) => p.n === now.n) + (e.key === 'ArrowDown' ? 1 : -1);
      if (l[k]) (go(l[k].n), draw('#an0'));
    }
    const row = e.target.closest?.('.ps'),
      step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (row && step) {
      e.preventDefault();
      const l = [...row.children];
      l[(l.indexOf(e.target) + step + l.length) % l.length].focus();
    }
  };
  return {
    /* at: the button. p: the problem it has now, or null. then gets the new one, or null for none.
       assign: it is for assigning a problem to something, and not for choosing one */
    open(at, p, then, assign) {
      if (reopened(box, at)) return;
      by = at;
      done = then;
      assigns = !!assign;
      had = p && Doc.list.some((x) => x.n === p.n) ? { n: p.n, part: p.part || '' } : null;
      now = had
        ? { ...had }
        : lab.sel && Doc.list.some((x) => x.n === lab.sel.n)
          ? { n: lab.sel.n, part: lab.sel.part || '' }
          : { n: Doc.list[0]?.n, part: '' };
      if (!Doc.list.length) return p && menu(at, [[tr('No problem'), () => then(null)]]);
      stale = !!p && !had;
      draw();
      box.showPopover();
      under(box, at);
      box.querySelector('#an0, #an1').focus();
    },
  };
})();
