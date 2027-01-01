/* The in-app tutorial. A lesson is a list of steps. A step lights one part of the window ("at") and says what it is for.
   With "wait", the step ends when the person has done it themselves, and "help" does it for them. */
const Tutorial = (() => {
  const $ = (id) => document.getElementById(id);
  const q = (s, from = document) => from.querySelector(s);
  const seen = (el) => !!el && el.getClientRects().length > 0;
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
  async function until(test, ms = 6000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (test()) return true;
      await pause(60);
    }
    return false;
  }
  const LESSONS = [];
  /* the tour is a lesson that is not in the list, and does not count as one that was finished */
  const TOUR = 'tour';
  let tour = null;
  const lessonAt = (i) => (i === TOUR ? tour : LESSONS[i]);
  const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>';

  let done = new Set(Fermat.learned);
  let now = null; /* { lesson, step, run } */
  let run = 0;
  let busy = Promise.resolve();

  /* ---- the light and the card ---- */
  const root = document.createElement('div');
  root.id = 'tut';
  root.popover = 'manual';
  root.innerHTML =
    '<i class="shade"></i><i class="shade"></i><i class="shade"></i><i class="shade"></i><i class="shade"></i><div class="ring"></div><div class="card" role="dialog" aria-labelledby="tuth" aria-describedby="tutb"></div>';
  const [top, right, bottom, left, cover] = root.querySelectorAll('.shade'),
    ring = q('.ring', root),
    card = q('.card', root);
  document.body.append(root);

  /* where something is in this window. The Reader has a frame of its own, which can start lower */
  function where(t) {
    const r = t.getBoundingClientRect(),
      f = t.ownerDocument !== document && t.ownerDocument.defaultView?.frameElement?.getBoundingClientRect();
    return f ? new DOMRect(r.left + f.left, r.top + f.top, r.width, r.height) : r;
  }
  /* the smallest box around everything a step points at */
  function box(at) {
    const things = [].concat(at?.() ?? []).filter(Boolean);
    const all = things.map(where).filter((r) => r.width && r.height);
    if (!all.length) return null;
    const pad = 6;
    const l = Math.max(7, Math.min(...all.map((r) => r.left)) - pad),
      t = Math.max(7, Math.min(...all.map((r) => r.top)) - pad),
      r = Math.min(innerWidth - 7, Math.max(...all.map((r) => r.right)) + pad),
      b = Math.min(innerHeight - 7, Math.max(...all.map((r) => r.bottom)) + pad);
    return r - l > 8 && b - t > 8 ? { l, t, r, b } : null;
  }
  const set = (el, l, t, w, h) =>
    Object.assign(el.style, { left: l + 'px', top: t + 'px', width: Math.max(0, w) + 'px', height: Math.max(0, h) + 'px' });
  function place() {
    if (!now) return;
    const step = lessonAt(now.lesson).steps[now.step],
      /* an open window is the only thing that can be used, so the card has to be inside it */
      home = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
    if (root.parentNode !== home) home.append(root);
    if (!root.matches(':popover-open')) root.showPopover();
    const b = box(step.at),
      W = innerWidth,
      H = innerHeight;
    ring.hidden = !b;
    /* a ring that moves asks for a click there. One that is still only shows what the text is about */
    ring.classList.toggle('do', !!step.wait && !now.did);
    const { l, t, r, b: d } = b || { l: 0, t: 0, r: 0, b: 0 };
    set(top, 0, 0, W, t);
    set(left, 0, t, l, d - t);
    set(right, r, t, W - r, d - t);
    set(bottom, 0, d, W, H - d);
    /* while a step only explains, what it points at cannot be clicked by accident */
    set(cover, l, t, step.wait || step.free ? 0 : r - l, d - t);
    set(ring, l, t, r - l, d - t);
    const w = card.offsetWidth,
      h = card.offsetHeight,
      gap = 18,
      fit = (v, most) => Math.max(12, Math.min(most - 12, v));
    let x = (W - w) / 2,
      y = (H - h) / 2;
    if (b) {
      const room = { right: W - r - w, left: l - w, below: H - d - h, above: t - h };
      const most = Object.keys(room).sort((a, b) => room[b] - room[a])[0];
      /* in a small window the card may cover the edge of what it points at, but not the middle */
      const side = [step.side, 'right', 'left', 'below', 'above'].find((s) => room[s] > gap + 8) || (room[most] > -90 && most);
      const cx = fit((l + r - w) / 2, W - w),
        cy = fit((t + d - h) / 2, H - h);
      if (side === 'right') [x, y] = [r + gap, cy];
      else if (side === 'left') [x, y] = [l - gap - w, cy];
      else if (side === 'below') [x, y] = [cx, d + gap];
      else if (side === 'above') [x, y] = [cx, t - gap - h];
      else [x, y] = [fit(r - w - 14, W - w), fit(d - h - 14, H - h)];
    }
    card.style.left = Math.round(fit(x, W - w)) + 'px';
    card.style.top = Math.round(fit(y, H - h)) + 'px';
  }
  (function follow() {
    if (now && !now.hold) place();
    requestAnimationFrame(follow);
  })();

  function draw() {
    const lesson = lessonAt(now.lesson),
      step = lesson.steps[now.step],
      last = now.step === lesson.steps.length - 1,
      next = now.lesson !== TOUR && LESSONS[now.lesson + 1],
      wait = step.wait && !now.did;
    card.innerHTML = `<div class="count"><span>${tr('{title}, {n} of {count}', { title: lesson.title, n: now.step + 1, count: lesson.steps.length })}</span><button class="x" aria-label="${tr('Leave the tutorial')}" title="${tr('Leave the tutorial')}">${CROSS}</button></div>
      <h2 id="tuth" tabindex="-1">${step.title}</h2><div id="tutb">${step.text.map((t) => `<p>${t}</p>`).join('')}</div>
      ${wait ? `<p class="turn" role="status">${tr('Your turn: {turn}', { turn: step.turn })}</p>` : ''}
      <div class="row">${now.step ? `<button class="ghost" data-t="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>${tr('Back')}</button>` : ''}<button class="${wait ? 'ghost' : 'pri'}" data-t="${wait ? 'help' : 'next'}"${wait ? ' style="margin-left:auto"' : ''}>${
        wait ? tr('Do it for me') : last ? (next ? tr('Next: {title}', { title: next.title }) : tr('Finish')) : tr('Next')
      }${wait || (last && !next) ? '' : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'}</button></div>`;
  }

  async function show(lesson, step, forward) {
    const mine = ++run;
    const L = lessonAt(lesson);
    closeLearn();
    if (now) now.hold = true;
    if (!forward && root.matches(':popover-open')) root.hidePopover();
    /* a step reached out of order first puts the window in the state it needs. Two of these never run at once */
    const before = busy;
    let free;
    busy = new Promise((ok) => (free = ok));
    await before;
    try {
      if (mine === run && !forward) await L.ready?.(step);
      if (mine === run) await L.steps[step].before?.();
    } finally {
      free();
    }
    if (mine !== run) return;
    const s = L.steps[step];
    /* going back to something already done: there is nothing left to wait for */
    now = { lesson, step, did: !!s.wait?.() };
    draw();
    place();
    if (!s.stay || !forward || document.activeElement === document.body) q('h2', card).focus({ preventScroll: true });
    if (!s.wait || now.did) return;
    while (mine === run && !s.wait()) await pause(120);
    if (mine !== run) return;
    const turn = q('.turn', card);
    turn.classList.add('ok');
    turn.textContent = tr('Done.');
    await pause(s.rest ?? 450);
    if (mine === run) go(1);
  }
  async function go(by) {
    const L = lessonAt(now.lesson);
    if (by > 0) await L.steps[now.step].after?.();
    if (now.step + by < L.steps.length) return show(now.lesson, now.step + by, by > 0);
    if (now.lesson === TOUR) {
      Practice.toured();
      stop();
      return finished();
    }
    done.add(now.lesson);
    Practice.finished([...done]);
    if (now.lesson + 1 < LESSONS.length) return show(now.lesson + 1, 0);
    stop();
    learn();
  }
  function stop() {
    run++;
    now = null;
    if (root.matches(':popover-open')) root.hidePopover();
    document.body.append(root);
  }
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.classList.contains('x')) {
      stop();
      return learn();
    }
    if (b.dataset.t === 'next') go(1);
    else if (b.dataset.t === 'back') go(-1);
    else if (b.dataset.t === 'help') {
      b.disabled = true;
      await lessonAt(now.lesson).steps[now.step].help();
    }
  });
  card.addEventListener('keydown', (e) => {
    /* plain keys pressed on the card are not meant for the app behind it. Shortcuts are */
    if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
  });
  /* Escape opens the lessons, wherever the cursor is */
  function listen(w) {
    w.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape' || !now) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        q('.x', card).click();
      },
      true,
    );
    w.addEventListener('cancel', (e) => now && e.preventDefault(), true);
  }
  listen(self);

  /* ---- the end of the tour, and the list of lessons ---- */
  /* the first n odd numbers make a square, so every finished lesson adds the next layer */
  function squares(n, of) {
    let s = '';
    for (let y = 0; y < of; y++)
      for (let x = 0; x < of; x++) {
        const layer = Math.max(x, y) + 1;
        s += `<rect x="${x + 0.03}" y="${of - 1 - y + 0.03}" width=".94" height=".94" fill="${layer > n ? '#ffffff14' : layer % 2 ? '#e58aa0' : '#fbe3e8'}"/>`;
      }
    return `<svg viewBox="0 0 ${of} ${of}" aria-hidden="true">${s}</svg>`;
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'learn';
  dialog.setAttribute('aria-labelledby', 'leh');
  document.body.append(dialog);
  const closeLearn = () => dialog.open && dialog.close();
  const NAME = String(Practice.start.you?.name || '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  /* after the tour */
  function finished() {
    dialog.innerHTML = `<div class="art">${squares(LESSONS.length, LESSONS.length)}</div>
      <div class="in"><h2 id="leh" tabindex="-1">${NAME ? tr('That was the tour, {name}', { name: NAME }) : tr('That was the tour')}</h2>
      <p>${tr('You can start with your own books and homework now.')}</p>
      <p>${tr('The lessons show every tool step by step. They stay in the menu at the top right, under <b>Learn Fermat</b>.')}</p>
      <div class="end"><button class="ghost" data-l="list">${tr('See the lessons')}</button><button class="pri" data-l="close" style="margin-left:auto">${tr('Start using Fermat')}</button></div></div>`;
    dialog.showModal();
    q('.pri', dialog).focus();
  }
  const steps = (l) => tr.n('{n} step', '{n} steps', l.steps.length);
  function learn() {
    const n = done.size,
      next = LESSONS.findIndex((_, i) => !done.has(i));
    const item = (l, i) =>
      `<li><button data-l="${i}" class="${done.has(i) ? 'fin' : ''}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/>${done.has(i) ? '<path d="M7.500 12.500l3 3 6-6.500"/>' : ''}</svg><b>${l.title}${done.has(i) ? `<span class="sr">, ${tr('finished')}</span>` : ''}</b><small>${steps(l)}</small><svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li>`;
    const group = (place) => LESSONS.map((l, i) => (l.place === place ? item(l, i) : '')).join('');
    dialog.innerHTML = `<div class="art">${squares(n, LESSONS.length)}<p>${n === LESSONS.length ? tr('You finished every lesson, and the square is complete.') : tr('Each lesson you finish adds a layer to the square: 1 tile, then 3, then 5. Exercise 4 on page 190 of the sample book asks you to prove that this always works.')}</p></div>
      <div class="in"><h2 id="leh" tabindex="-1">${tr('Learn Fermat')}</h2>
      <ul><li><button data-l="${TOUR}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8.500l5 3.500-5 3.500z"/></svg><b>${tr('Take the short tour')}</b><small>${steps(tour)}</small><svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></li></ul>
      <h3>${tr('Reader')}</h3><ul>${group('reader')}</ul>${LESSONS.some((l) => l.place === 'lab') ? `<h3>${tr('Lab')}</h3><ul>${group('lab')}</ul>` : ''}
      <div class="end"><button class="ghost" data-l="close">${tr('Close')}</button>${next < 0 ? '' : `<button class="pri" data-l="${next}" style="margin-left:auto">${n ? tr('Continue') : tr('Start')}</button>`}</div></div>`;
    if (!dialog.open) dialog.showModal();
    q('h2', dialog).focus();
  }
  /* Escape on the list leaves the tutorial, as its Close button does */
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    Practice.close();
  });
  dialog.addEventListener('click', (e) => {
    const b = e.target.closest('[data-l]');
    if (!b) return;
    if (b.dataset.l === 'close') Practice.close();
    else if (b.dataset.l === 'list') learn();
    else show(b.dataset.l === TOUR ? TOUR : +b.dataset.l, 0);
  });

  return { LESSONS, $, q, seen, pause, until, listen, learn, show, addTour: (t) => (tour = t), startTour: () => show(TOUR, 0) };
})();
