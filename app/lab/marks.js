/* Highlights in the document, and finding text in it. A place is a block of the page and two offsets in its text, so it survives zooming. */
const Marks = (() => {
  const pin = $('pin'),
    near = $('near'),
    pop = $('hlp');
  const COLORS = ['yellow', 'green', 'blue', 'pink'],
    shade = (c) => `rgb(${(HL[c] || HL.yellow)[1]} / 0.55)`;
  const boxes = () => [...pin.querySelectorAll('.tl, .sheet > [data-b]')];
  /* the text a reader can see: a formula also carries a hidden copy of itself */
  function nodes(box) {
    const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, (n) =>
        n.parentElement.closest('.katex-mathml') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      ),
      out = [];
    while (w.nextNode()) out.push(w.currentNode);
    return out;
  }
  const list = () => (lab?.doc ? (lab.doc.hl ??= []) : []);
  const mine = () => [...new Set([Conf.hl, ...COLORS])];

  /* the selection as places */
  function places() {
    const s = getSelection();
    if (!s.rangeCount || s.isCollapsed || !$('page').contains(s.anchorNode)) return [];
    const r = s.getRangeAt(0),
      out = [];
    boxes().forEach((b, i) => {
      if (!r.intersectsNode(b)) return;
      let from = 0,
        to = 0;
      for (const n of nodes(b)) {
        if (n === r.startContainer) from += r.startOffset;
        else if (r.comparePoint(n, n.length) < 0) from += n.length;
        if (n === r.endContainer) to += r.endOffset;
        else if (r.comparePoint(n, 0) <= 0) to += n.length;
      }
      if (to > from) out.push([i, from, to]);
    });
    return out;
  }
  /* where a place is on the page. A formula counts as a whole */
  function rects([i, from, to], all = boxes()) {
    const base = pin.getBoundingClientRect(),
      out = [],
      sums = new Set();
    let at = 0;
    for (const n of all[i] ? nodes(all[i]) : []) {
      const a = Math.max(0, from - at),
        b = Math.min(n.length, to - at),
        k = n.parentElement.closest('.katex');
      at += n.length;
      if (b <= a) continue;
      if (k) {
        if (sums.has(k)) continue;
        sums.add(k);
      }
      const r = document.createRange();
      r.setStart(n, a);
      r.setEnd(n, b);
      for (const q of k ? [k.getBoundingClientRect()] : r.getClientRects())
        if (q.width > 1 && q.height > 3) out.push([q.left - base.left, q.top - base.top, q.width, q.height]);
    }
    return out;
  }
  let shown = [];
  function paint() {
    pin.querySelectorAll('.hls').forEach((x) => x.remove());
    shown = [];
    if (!lab?.doc) return;
    const all = boxes(),
      layer = document.createElement('div');
    layer.className = 'hls';
    const put = (r, css, cls = '') => {
      const d = document.createElement('i');
      d.className = cls;
      d.style.cssText = `left:${r[0]}px;top:${r[1]}px;width:${r[2]}px;height:${r[3]}px;${css}`;
      layer.append(d);
    };
    for (const h of list())
      for (const p of h.at)
        for (const r of rects(p, all)) (shown.push([h, r]), put(r, `background:${shade(h.c)}`, /^(sky|amber)$/.test(h.c) ? 'ul' : ''));
    hits.forEach((p, k) => rects(p, all).forEach((r) => put(r, '', k === now ? 'fnd now' : 'fnd')));
    if (layer.childElementCount) pin.append(layer);
  }
  let due = 0;
  const later = () => {
    due ||= requestAnimationFrame(() => {
      due = 0;
      paint();
    });
  };
  new ResizeObserver(later).observe(pin);

  /* ---- a passage that was just selected ---- */
  let passage = '',
    held = [];
  const dots = (on) =>
    mine()
      .map(
        (c) =>
          `<button class="dot" data-c="${c}" style="--c:${shade(c)}" aria-label="${esc(tr('Highlight: {color}', { color: HL[c][0] }))}" title="${esc(HL[c][0])}" aria-pressed="${c === on}"></button>`,
      )
      .join('');
  const place = (el, r) => {
    el.style.left = Math.max(8, Math.min(r.left + r.width / 2 - el.offsetWidth / 2, innerWidth - el.offsetWidth - 8)) + 'px';
    el.style.top = (r.bottom + el.offsetHeight + 14 < innerHeight ? r.bottom + 7 : Math.max(60, r.top - el.offsetHeight - 7)) + 'px';
  };
  const hide = () => (near.hidden = true);
  function offer(text) {
    passage = text;
    held = places();
    if (!held.length) return;
    near.innerHTML = `${dots()}<span></span><button data-w="ask">${tr('Ask about this')}</button><button data-w="see">${tr('Visualize this')}</button><button data-w="book">${tr('Find in a textbook')}</button>`;
    near.hidden = false;
    place(near, getSelection().getRangeAt(0).getBoundingClientRect());
  }
  function add(c) {
    const h = { id: uid(), c, at: held, text: passage };
    list().push(h);
    getSelection().removeAllRanges();
    hide();
    paint();
    touch();
  }
  near.onmousedown = (e) => e.preventDefault();
  near.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.c) return add(b.dataset.c);
    hide();
    b.dataset.w === 'book' ? Link.find(passage, held) : b.dataset.w === 'ask' ? Chat.about(passage) : App.visualize(passage);
  };
  document.addEventListener('selectionchange', () => getSelection().isCollapsed && hide());
  $('page').addEventListener('scroll', hide);

  /* ---- a highlight that is there already ---- */
  let on = null;
  function hit(e) {
    const b = pin.getBoundingClientRect(),
      x = e.clientX - b.left,
      y = e.clientY - b.top;
    return shown.findLast(([, r]) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3])?.[0];
  }
  function open(h, at) {
    on = h;
    pop.innerHTML = `<div>${dots(h.c)}</div><button data-w="ask">${tr('Ask about this')}</button><button data-w="see">${tr('Visualize this')}</button><button data-w="book">${tr('Find in a textbook')}</button><button data-w="rm">${tr('Remove highlight')}</button>`;
    pop.showPopover();
    place(pop, at);
  }
  pop.onclick = (e) => {
    const b = e.target.closest('button'),
      h = on;
    if (!b || !h) return;
    pop.hidePopover();
    if (b.dataset.c) return ((h.c = b.dataset.c), paint(), touch());
    if (b.dataset.w === 'ask') return Chat.about(h.text);
    if (b.dataset.w === 'see') return App.visualize(h.text);
    if (b.dataset.w === 'book') return Link.find(h.text, h.at);
    const l = list(),
      k = l.indexOf(h);
    l.splice(k, 1);
    paint();
    touch();
    toast(tr('Removed the highlight'), () => {
      l.splice(k, 0, h);
      paint();
      touch();
    });
  };
  function go(place) {
    const r = rects(place)[0],
      p = $('page');
    if (r && (r[1] < p.scrollTop + 30 || r[1] > p.scrollTop + p.clientHeight - 90)) p.scrollTo({ top: r[1] - p.clientHeight / 3 });
  }

  /* ---- finding text ---- */
  let hits = [],
    now = -1;
  const bar = $('dfind'),
    field = $('dfq');
  /* spaces are left out on both sides, because a PDF does not always have them between words */
  function search() {
    const q = field.value.toLowerCase().replace(/\s+/g, '');
    hits = [];
    if (q)
      boxes().forEach((b, i) => {
        const raw = nodes(b)
            .map((n) => n.data)
            .join(''),
          map = [];
        let s = '';
        for (let k = 0; k < raw.length; k++) if (/\S/.test(raw[k])) ((s += raw[k].toLowerCase()[0]), map.push(k));
        for (let k = s.indexOf(q); k >= 0 && hits.length < 500; k = s.indexOf(q, k + q.length))
          hits.push([i, map[k], map[k + q.length - 1] + 1]);
      });
    now = hits.length ? 0 : -1;
    move(0);
  }
  function move(d) {
    if (hits.length) ((now = (now + d + hits.length) % hits.length), go(hits[now]));
    $('dfn').textContent = !field.value.trim() ? '' : hits.length ? tr('{n} of {all}', { n: now + 1, all: hits.length }) : tr('No matches');
    paint();
  }
  function find(yes = true) {
    if (yes && !lab?.doc) return;
    bar.hidden = !yes;
    $('df')?.setAttribute('aria-expanded', yes);
    if (yes) (field.focus(), field.select(), search());
    else ((hits = []), (now = -1), paint());
  }
  field.oninput = search;
  bar.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) b.dataset.d ? move(+b.dataset.d) : (find(false), $('df').focus());
  };
  bar.onkeydown = (e) => {
    if (e.key === 'Enter') (e.preventDefault(), move(e.shiftKey ? -1 : 1));
    if (e.key === 'Escape') (e.stopPropagation(), find(false), $('df').focus());
  };
  addEventListener('keydown', (e) => {
    if (Keys.match(e, 'find') && lab?.doc && !$('doc').hidden && !document.querySelector('dialog[open]')) (e.preventDefault(), find());
  });

  return {
    paint,
    later,
    boxes,
    offer,
    hit,
    open,
    find,
    go,
    list,
    get finding() {
      return !bar.hidden;
    },
    reset() {
      bar.hidden = true;
      hits = [];
      now = -1;
    },
  };
})();
