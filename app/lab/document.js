/* The document column: shows a document, finds the problems in it, and moves between them. */
const Doc = (() => {
  const api = { found: null, list: [], pages: 0, onselect: null };
  let anchors = [],
    token = 0,
    pageText = [];
  const v = () => (lab.view ??= { zoom: 1, size: 16, font: 'serif', gap: 1.5 });

  /* ---- finding problems ----
     lines: [{ s, gap }], where gap marks extra space above. Numbered schemes are tried first, and the one that counts up best wins. */
  const WORD =
      /^(?:problem|question|exercise|task|q|aufgabe|übung|ejercicio|problema|exercice|problème|exercício|questão|题目?|第)\s*#?\s*(\d{1,3}(?:\.\d+)*)\s*[.:)–-]?\s*(.*)$/i,
    DOT = /^(\d{1,3}(?:\.\d+)?)\s*[.)]\s+(.*)$/,
    PAREN = /^\((\d{1,3})\)\s*(.*)$/;
  const PART = /^\(([a-z])\)\s*(.*)$|^([a-z])[.)]\s+(.*)$/;
  const TASK =
    /\b(show|prove|find|compute|calculate|evaluate|determine|give|how many|what is|what are|explain|draw|sketch|solve|count|describe|state|verify|is it|does|write|suppose|let)\b|(?<!\p{L})(zeige|beweise|finde|berechne|bestimme|wie viele|erkläre|gib|demuestr[ae]|muestr[ae]|calcul[ae]r?|determin[ae]r?|encuentr[ae]|cuántos|explic[ae]|expliquer?|montr(?:er|ez)|démontr(?:er|ez)|calculez|détermin(?:er|ez)|trouve[rz]|combien|mostre|prove|encontre|quantos)(?!\p{L})|证明|求|计算|解释|多少/iu;
  function climb(lines, re) {
    let best = [];
    for (let s = 0; s < Math.min(lines.length, 80); s++) {
      const m0 = re.exec(lines[s].s);
      if (!m0 || (parseFloat(m0[1]) > 3 && best.length)) continue;
      const got = [];
      let last = null;
      for (let i = s; i < lines.length; i++) {
        const m = re.exec(lines[i].s);
        if (!m) continue;
        const n = m[1].split('.').map(Number),
          ok =
            !last ||
            (n.length === last.length &&
              (n.length > 1
                ? n[0] === last[0]
                  ? n[1] > last[1] && n[1] <= last[1] + 3
                  : n[0] === last[0] + 1 && n[1] <= 2
                : n[0] > last[0] && n[0] <= last[0] + 3));
        if (ok) (got.push({ n: m[1], line: i, rest: m[2] }), (last = n));
      }
      if (got.length > best.length) best = got;
    }
    return best;
  }
  const clean = (s) =>
    s
      .replace(/\\\w+|[${}]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  /* a short name from the first sentence that asks for something */
  function summarize(text) {
    const s = clean(
        text
          .replace(/\(\s*\d+\s*(points?|pts?\.?)\s*\)\.?/gi, ' ')
          .trim()
          .replace(/^\s*(\(?\w{1,2}[.)]|[•*-])\s*/, ''),
      ).split(/(?<=[.?!:])\s+/),
      t = (
        s.find(
          (x) =>
            !/the following/i.test(x) &&
            /\b(show|prove|find|compute|calculate|evaluate|determine|how many|explain|draw|sketch|solve|count|describe|verify)\b/i.test(x),
        ) ||
        s[0] ||
        ''
      )
        .replace(
          /^.*?\b(?=(show|prove|find|compute|calculate|evaluate|determine|how many|explain|draw|sketch|solve|count|describe|verify)\b)/i,
          '',
        )
        .replace(/^(show|prove|verify) that\s+/i, (m) => m)
        .replace(/[.:?!]+$/, '');
    const w = t.split(' '),
      out = w.slice(0, 7).join(' ');
    return (out[0] || '').toUpperCase() + out.slice(1) + (w.length > 7 ? '…' : '') || tr('Untitled problem');
  }
  function heading(rest) {
    const m = /^\(([^()]{3,70}?)(?:,\s*\d+\s*(?:points?|pts?\.?))?\)/.exec(rest),
      pts = /^(.{2,60}?)\s*[([]\s*\d+\s*(?:points?|pts?\.?)\s*[)\]]\s*\.?$/i.exec(rest);
    if (pts) return clean(pts[1]);
    if (m && !/^\d+\s*(points?|pts)/i.test(m[1])) return clean(m[1]);
    return '';
  }
  function detect(lines) {
    const word = climb(lines, WORD),
      dot = climb(lines, DOT),
      par = climb(lines, PAREN);
    let got = [word, dot, par].sort((a, b) => b.length - a.length)[0],
      numbered = true;
    if (word.length && word.length * 2 >= got.length) got = word;
    if (got.length < 2 && !(got.length === 1 && (got === word || /^1$/.test(got[0]?.n)))) {
      numbered = false;
      got = [];
      const starts = lines.map((l, i) => (i === 0 || l.gap || /^[•▪◦*-]\s/.test(l.s) ? i : -1)).filter((i) => i >= 0);
      starts.forEach((a, k) => {
        const t = lines
          .slice(a, starts[k + 1] ?? lines.length)
          .map((l) => l.s)
          .join(' ');
        if (
          t.length > 25 &&
          TASK.test(t) &&
          !PART.test(t) &&
          !/^(due|homework|instructions?|please|note|name)\b/i.test(t) &&
          !/\b(due|submit|gradescope|justify every|work together)\b/i.test(t)
        )
          got.push({ n: String(got.length + 1), line: a, rest: '' });
      });
    }
    got.forEach((p, i) => {
      p.end = got[i + 1]?.line ?? lines.length;
      p.parts = [];
      let next = 97;
      for (let k = p.line; k < p.end; k++) {
        const s = k === p.line ? p.rest.replace(/^\([^()]*(points?|pts)[^()]*\)\.?\s*/i, '') : lines[k].s,
          m = PART.exec(s);
        const c = m && (m[1] || m[3]);
        if (c && c.charCodeAt(0) === next) {
          if (p.parts.length) p.parts.at(-1).end = k;
          p.parts.push({ n: c, line: k, end: p.end });
          next++;
        }
      }
      if (p.parts.length < 2) p.parts = [];
      p.text = lines
        .slice(p.line, p.end)
        .map((l) => l.raw ?? l.s)
        .join(lines[0].raw !== undefined ? '\n\n' : '\n');
      for (const q of p.parts)
        q.text = lines
          .slice(q.line, q.end)
          .map((l) => l.raw ?? l.s)
          .join('\n');
      const stem =
        p.parts.length && p.parts[0].line > p.line
          ? lines
              .slice(p.line, p.parts[0].line)
              .map((l) => l.raw ?? l.s)
              .join(' ')
          : '';
      p.title = heading(p.rest) || summarize((stem.length > 25 ? stem : p.text).replace(WORD, '$2').replace(DOT, '$2'));
    });
    return { numbered, list: got };
  }

  /* PDF.js is only loaded once a lab has a PDF */
  let pdfjs;
  async function openPDF(data) {
    const at = new URL('../vendor/pdfjs/', location).href;
    pdfjs ??= import(at + 'pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = at + 'pdf.worker.min.mjs';
      return m;
    });
    return (await pdfjs).getDocument({
      enableHWA: await Gpu.ready,
      data,
      cMapUrl: at + 'cmaps/',
      standardFontDataUrl: at + 'standard_fonts/',
      wasmUrl: at + 'wasm/',
      iccUrl: at + 'iccs/',
    }).promise;
  }
  /* where a piece of text sits on a page */
  const spot = (vp, [a, b, c, d, e, f]) => {
    const v = vp.transform;
    return [
      v[0] * a + v[2] * b,
      v[1] * a + v[3] * b,
      v[0] * c + v[2] * d,
      v[1] * c + v[3] * d,
      v[0] * e + v[2] * f + v[4],
      v[1] * e + v[3] * f + v[5],
    ];
  };
  /* pieces of text on one baseline make a line */
  function rowsOf(tc, vp) {
    const rows = [];
    for (const it of tc.items) {
      if (!it.str.trim()) continue;
      const m = spot(vp, it.transform),
        size = Math.hypot(m[2], m[3]) || 10,
        y = m[5],
        x = m[4];
      const r = rows.find((q) => Math.abs(q.y - y) < size * 0.45);
      r
        ? (r.bits.push([x, it.str, it.width * vp.scale]), (r.size = Math.max(r.size, size)))
        : rows.push({ y, size, bits: [[x, it.str, it.width * vp.scale]] });
    }
    rows.sort((a, c) => a.y - c.y);
    for (const r of rows) {
      r.bits.sort((a, c) => a[0] - c[0]);
      let s = '',
        end = null;
      for (const [x, t, w] of r.bits) {
        s += (end !== null && x - end > r.size * 0.12 && !/\s$/.test(s) ? ' ' : '') + t;
        end = x + w;
      }
      r.s = s.trim();
    }
    return rows;
  }
  /* ---- showing a document ---- */
  let shownDoc, near;
  async function open() {
    near?.disconnect();
    const mine = ++token,
      d = lab.doc,
      pin = $('pin');
    api.found = null;
    api.list = [];
    anchors = [];
    pageText = [];
    api.pages = 0;
    pin.innerHTML = '';
    Marks.reset();
    $('page').scrollTop = 0;
    look();
    if (!d) {
      pin.innerHTML = `<div id="nodoc"><svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/></svg><b>${tr('No document in this lab')}</b><p>${tr('Add your homework to highlight it, jump between its problems and ask about them.')}</p><button class="pri" data-open>${tr('Add a file')}</button><p class="tip">${tr('PDF, Markdown, LaTeX or text')}</p></div>`;
      return bar();
    }
    if (d.kind === 'text') {
      const blocks = d.text
        .replace(/\r/g, '')
        .split(/\n\s*\n/)
        .map((b) => b.trim())
        .filter(Boolean);
      const lines = blocks.map((b) => ({ s: b.replace(/^#+\s*/, '').replace(/\n/g, ' '), raw: b, gap: true }));
      const got = detect(lines);
      pin.innerHTML = `<div class="sheet">${d.from ? `<button class="src" data-src><svg viewBox="0 0 24 24"><path d="M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20"/></svg><span>${tr('{book}, page {n}', { book: esc(d.from.book), n: esc(d.from.label) })}</span></button>` : ''}${blocks
        .map((b, i) => {
          const p = got.numbered && got.list.find((x) => x.line === i),
            h = /^(#+)\s*(.*)/.exec(b);
          if (p && b.length < 90)
            return `<h2 data-b="${i}">${rich(b.replace(/\s*\((\d+ points?)\)$/, ''), true)}<small>${/\((\d+ points?)\)$/.exec(b)?.[1] || ''}</small></h2>`;
          if (h) return `<h1 data-b="${i}">${rich(h[2], true)}</h1>`;
          return `<div data-b="${i}">${rich(b)}</div>`;
        })
        .join('')}</div>`;
      anchors = [...pin.querySelectorAll('[data-b]')].map((el) => ({ el }));
      return done(got, mine);
    }
    /* a PDF */
    pin.innerHTML = `<p class="tip" style="padding:20px">${tr('Opening the document…')}</p>`;
    bar();
    try {
      const f = await Files.get('doc:' + d.file);
      if (!f) throw Error(tr('The file is no longer on this computer. Add it again.'));
      const doc = await openPDF(f);
      if (mine !== token) return void doc.destroy();
      shownDoc?.destroy();
      shownDoc = doc;
      pin.innerHTML = '';
      const W = 760,
        all = [],
        N = Math.min(doc.numPages, 60),
        jobs = [];
      api.pages = N;
      for (let i = 1; i <= N; i++) {
        const pg = await doc.getPage(i),
          vp = pg.getViewport({ scale: W / pg.getViewport({ scale: 1 }).width }),
          tc = await pg.getTextContent();
        if (mine !== token) return;
        const b = document.createElement('div');
        b.className = 'pdfp';
        b.style.aspectRatio = vp.width / vp.height;
        pin.append(b);
        jobs.push([pg, vp, tc, b]);
        const rows = rowsOf(tc, vp);
        rows.forEach((r, k) => {
          all.push({ s: r.s, gap: k === 0 || r.y - rows[k - 1].y > r.size * 1.75, box: b, y: (r.y - r.size) / vp.height });
        });
        pageText[i - 1] = rows.map((r) => r.s).join('\n');
      }
      anchors = all;
      done(detect(all), mine, all.length ? '' : tr('This PDF has no text in it, so its problems can’t be found. It may be a scan.'));
      /* each page is drawn when it is about to be seen */
      const page = new Map(jobs.map(([pg, vp, , b]) => [b, [pg, vp, b]]));
      for (const [, vp, tc, b] of jobs) b.append(layer(vp, tc));
      near = new IntersectionObserver(
        (seen) => {
          for (const s of seen)
            if (s.isIntersecting && mine === token) {
              near.unobserve(s.target);
              paint(...page.get(s.target), d).catch((e) => mine === token && console.error(e));
            }
        },
        { root: $('page'), rootMargin: '1200px' },
      );
      page.forEach((_, b) => near.observe(b));
      Marks.later();
    } catch (e) {
      if (mine !== token) return;
      pin.innerHTML = `<div id="nodoc"><b>${tr('This document could not be opened')}</b><p>${esc(e.name === 'PasswordException' ? tr('It needs a password, which Fermat can’t ask for yet.') : e.message)}</p><button class="pri" data-open>${tr('Choose another file')}</button></div>`;
      bar();
    }
  }
  /* the words of a page, to select. They are there from the start, because highlights and Find go through all of them */
  function layer(vp, tc) {
    const t = document.createElement('div'),
      g = document.createElement('canvas').getContext('2d');
    t.className = 'tl';
    for (const it of tc.items) {
      if (!it.str) continue;
      const m = spot(vp, it.transform),
        size = Math.hypot(m[2], m[3]),
        s = document.createElement('span');
      s.textContent = it.str;
      g.font = `${size}px serif`;
      s.style.cssText = `left:${(m[4] / vp.width) * 100}%;top:${((m[5] - size * 0.85) / vp.height) * 100}%;font:${(size / vp.width) * 100}cqw/1 serif;transform:scaleX(${(it.width * vp.scale) / (g.measureText(it.str).width || 1)})`;
      t.append(s);
    }
    return t;
  }
  async function paint(pg, vp, b, d) {
    const c = document.createElement('canvas');
    c.width = vp.width * 1.6;
    c.height = vp.height * 1.6;
    await pg.render({ canvas: c, viewport: vp, transform: [1.6, 0, 0, 1.6, 0, 0] }).promise;
    b.prepend(c);
    /* a small picture of the first page, for the menu of labs */
    if (pg.pageNumber === 1 && !d.thumb && lab?.doc === d) {
      const k = document.createElement('canvas');
      k.width = 300;
      k.height = 190;
      k.getContext('2d').drawImage(c, 0, 0, 300, (300 * c.height) / c.width);
      d.thumb = k.toDataURL('image/jpeg', 0.7);
      draftLab();
    }
  }
  function done(got, mine, note) {
    if (mine !== token) return;
    if (lab.doc.from && !got.numbered) got.list = []; // a passage from a textbook is not a list of problems
    api.found = got;
    api.list = got.list;
    api.note = note || (got.list.length || lab.doc.from ? '' : tr('No problems were found in this document'));
    /* one problem is always chosen, and one part when it has parts */
    const was = lab.sel,
      p = api.list.find((x) => x.n === was?.n) || api.list[0];
    lab.sel = p ? { n: p.n, part: p.parts.some((q) => q.n === was?.part) ? was.part : p.parts[0]?.n || '' } : null;
    bar();
    knob();
    if (was && p) focus(false, !p.parts.length || lab.sel.part === p.parts[0].n);
    if (!got.numbered && got.list.length && !lab.doc.sample) nameThem(mine);
    api.onselect?.();
    api.onfound?.();
  }
  /* better names for problems without numbers. The first names stay if this can't run */
  async function nameThem(mine) {
    if (lab.doc.names?.length === api.list.length) return (api.list.forEach((p, i) => (p.title = lab.doc.names[i])), bar());
    if (!AI.ready()) return;
    const r = await Answer.json(
      `Give each homework problem a title of 3 to 6 plain words that says what it asks. No LaTeX. Reply with JSON only: ["title", ...], in order, ${api.list.length} titles.\n\n${api.list.map((p, i) => `<problem ${i + 1}>\n${p.text.slice(0, 700)}\n</problem>`).join('\n')}`,
      'low',
    ).catch(() => null);
    if (mine !== token || !Array.isArray(r) || r.length !== api.list.length) return;
    lab.doc.names = r.map((t) => String(t).slice(0, 70));
    api.list.forEach((p, i) => (p.title = lab.doc.names[i]));
    bar();
  }

  /* ---- the problem selector, which floats over the document ---- */
  const ARROW = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  let drawing = false;
  function bar() {
    const s = lab.sel,
      i = api.list.findIndex((p) => p.n === s?.n),
      p = api.list[i],
      n = api.list.length;
    $('dh').hidden = !lab.doc;
    const nav = !n
      ? `<span class="nt">${esc(api.found ? api.note : '')}</span>`
      : `<button class="ib" id="pp" aria-label="${tr('Previous problem')}" title="${tr('Previous problem')}" ${i <= 0 ? 'disabled' : ''}>${ARROW('M15 5l-7 7 7 7')}</button>
        ${
          api.found.numbered
            ? `<span class="pn"><input id="pn" aria-label="${tr('Problem, out of {n}', { n: esc(api.list.at(-1).n) })}" autocomplete="off" value="${p ? esc(s.n) : ''}" placeholder="–" title="${tr('Type a number to go to that problem')}"><span>/${esc(api.list.at(-1).n)}</span></span>`
            : `<button id="pd" aria-haspopup="menu" title="${p ? esc(p.title) : tr('Choose a problem')}"><span>${p ? esc(p.title) : tr('Choose a problem')}</span>${ARROW('M7 10l5 5 5-5')}</button>`
        }
        <button class="ib" id="nx" aria-label="${tr('Next problem')}" title="${tr('Next problem')}" ${i === n - 1 ? 'disabled' : ''}>${ARROW('M9 5l7 7-7 7')}</button>${p?.parts.length ? `<label class="pn"><span>${tr('Part')}</span><select id="pq" title="${tr('Choose a part')}">${p.parts.map((q) => `<option ${q.n === s.part ? 'selected' : ''}>${esc(q.n)}</option>`).join('')}</select></label>` : ''}`;
    drawing = true; // replacing a focused field fires its change event
    $('dh').innerHTML =
      `${nav}<span class="gap"></span><button class="ib" id="df" aria-label="${tr('Find in the document')}" title="${tr('Find ({key})', { key: keyName('find') })}" aria-expanded="${Marks.finding}"><svg viewBox="0 0 24 24"><circle cx="10.500" cy="10.500" r="6"/><path d="M15 15l5 5"/></svg></button><button class="ib" id="ds" aria-label="${tr('Document settings')}" title="${tr('Document settings')}"><svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/></svg></button>`;
    drawing = false;
  }
  /* the problems of a document that does not number them */
  function list(at) {
    const s = lab.sel,
      d = $('plist');
    d.innerHTML = api.list
      .map((p) => `<button role="menuitem" data-n="${esc(p.n)}" ${p.n === s?.n ? 'aria-current="true"' : ''}>${esc(p.title)}</button>`)
      .join('');
    d.showPopover();
    under(d, at);
    (d.querySelector('[aria-current]') || d.firstElementChild).focus();
  }
  $('plist').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    $('plist').hidePopover();
    select(b.dataset.n);
    $('pd')?.focus();
  };
  $('plist').onkeydown = (e) => {
    const l = [...$('plist').children],
      d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d) (e.preventDefault(), l[(l.indexOf(document.activeElement) + d + l.length) % l.length].focus());
  };

  /* ---- the scroll bar ---- */
  const page = $('page'),
    PAD = 12;
  const sizes = () => {
    const H = $('trk').clientHeight,
      all = page.scrollHeight,
      max = Math.max(0, all - page.clientHeight),
      k = Math.min(H, Math.max(44, (page.clientHeight / all) * H));
    return { H, max, k };
  };
  function knob() {
    const { H, max, k } = sizes(),
      y = max ? (page.scrollTop / max) * (H - k) : 0;
    $('knob').hidden = !max;
    $('knob').style.cssText = `height:${k}px;transform:translateY(${y}px)`;
    $('past').style.height = y + k / 2 + 'px';
    $('knob').setAttribute('aria-valuenow', max ? Math.round((page.scrollTop / max) * 100) : 0);
  }
  let due = 0;
  const later = () => {
    due ||= requestAnimationFrame(() => {
      due = 0;
      lab && knob();
    });
  };
  page.addEventListener('scroll', knob, { passive: true });
  for (const el of [page, $('pin')]) new ResizeObserver(later).observe(el);
  $('trk').parentElement.onpointerdown = (e) => {
    const { H, max, k } = sizes(),
      box = $('trk').getBoundingClientRect(),
      on = e.target === $('knob'),
      from = on ? e.clientY - $('knob').getBoundingClientRect().top : k / 2,
      el = e.currentTarget,
      go = (m) => (page.scrollTop = ((m.clientY - box.top - from) / (H - k)) * max);
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (!on) go(e);
    el.onpointermove = go;
    el.onpointerup = el.onpointercancel = () => (el.onpointermove = null);
  };
  $('knob').onkeydown = (e) => {
    const d = { ArrowDown: 60, ArrowUp: -60, PageDown: page.clientHeight * 0.9, PageUp: -page.clientHeight * 0.9, Home: -1e7, End: 1e7 }[
      e.key
    ];
    if (d) (e.preventDefault(), page.scrollBy(0, d));
  };

  /* without a part, the first one is chosen */
  function select(n, part = '', quiet) {
    const p = api.list.find((x) => x.n === n);
    if (!p || (part && !p.parts.some((q) => q.n === part))) return false;
    lab.sel = { n, part: part || p.parts[0]?.n || '' };
    bar();
    if (!quiet) focus(true, !part);
    api.onselect?.();
    draftLab();
    return true;
  }
  function step(d) {
    const p = api.list[api.list.findIndex((x) => x.n === lab.sel?.n) + d];
    if (p) select(p.n);
  }
  /* "2", "2b" or "2 (b)" */
  function jump(text) {
    const m = /^\s*(?:problem|question)?\s*(\d+(?:\.\d+)*)\s*\(?([a-z])?\)?\s*$/i.exec(text);
    if (!text.trim()) return bar();
    if (!m || !select(m[1], (m[2] || '').toLowerCase()))
      (toast(
        m && m[2] && api.list.some((p) => p.n === m[1])
          ? tr('Problem {n} has no part {part}.', { n: m[1], part: m[2] })
          : tr('There is no problem {n} in this document.', { n: text.trim() }),
      ),
        bar());
  }
  /* where a problem sits: one box for each page it touches */
  function region(p = api.list.find((x) => x.n === lab.sel?.n), q = lab.sel?.part ? p?.parts.find((x) => x.n === lab.sel.part) : p) {
    if (!p) return [];
    const a = anchors.slice(q.line, q.end),
      base = $('pin').getBoundingClientRect(),
      out = [];
    if (a[0]?.el) {
      const t = a[0].el.getBoundingClientRect(),
        b = a.at(-1).el.getBoundingClientRect(),
        w = $('pin').querySelector('.sheet').getBoundingClientRect();
      return [{ x: w.left - base.left + 6, w: w.width - 12, y: t.top - base.top - 6, h: b.bottom - t.top + 12 }];
    }
    for (const b of new Set(a.map((l) => l.box))) {
      const r = b.getBoundingClientRect(),
        on = a.filter((l) => l.box === b),
        after = anchors[q.end],
        y0 = on[0].y,
        y1 = after?.box === b ? after.y : Math.min(1, on.at(-1).y + 0.04);
      out.push({ x: r.left - base.left, w: r.width, y: r.top - base.top + y0 * r.height - 4, h: (y1 - y0) * r.height + 2 });
    }
    return out;
  }
  function focus(flash, whole) {
    const p = api.problem(),
      r = whole ? region(p, p) : region();
    if (!r.length) return;
    const pad = parseFloat(getComputedStyle(page).paddingTop);
    page.scrollTo({
      top: r[0].y + pad - PAD,
      behavior: flash && !Prefs.calm() ? 'smooth' : 'instant',
    });
    if (!flash) return;
    $('pin')
      .querySelectorAll('.flash')
      .forEach((f) => f.remove());
    for (const b of r) {
      const f = document.createElement('div');
      f.className = 'flash';
      f.style.cssText = `left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`;
      f.onanimationend = () => f.remove();
      $('pin').append(f);
    }
  }
  function look() {
    const s = v(),
      p = $('pin');
    p.style.setProperty('--z', s.zoom);
    p.style.setProperty('--ds', s.size + 'px');
    p.style.setProperty('--dg', s.gap);
    p.style.setProperty('--df', s.font === 'sans' ? "'Manrope', system-ui, sans-serif" : "'Newsreader', Georgia, serif");
  }
  function zoom(z) {
    const was = page.scrollTop / (page.scrollHeight || 1);
    v().zoom = Math.min(3, Math.max(0.5, Math.round(z * 10) / 10));
    look();
    page.scrollTop = was * page.scrollHeight;
    draftLab();
  }
  const pageNow = () => {
    const t = $('page').getBoundingClientRect().top + 90;
    return Math.max(
      0,
      [...$('pin').querySelectorAll('.pdfp')].findIndex((p) => p.getBoundingClientRect().bottom > t),
    );
  };
  function settings(at) {
    const s = v(),
      typed = lab.doc?.kind === 'text',
      d = $('dset');
    d.innerHTML = lab.doc
      ? `<h2>${esc(lab.doc.name)}</h2>${api.pages ? `<div class="f"><label for="dp">${tr('Page')}</label><span><input type="number" id="dp" min="1" max="${api.pages}" value="${pageNow() + 1}"> ${tr('of {n}', { n: api.pages })}</span></div>` : ''}
      <div class="f"><label for="dzr">${tr('Zoom')} <output id="dz">${Math.round(s.zoom * 100)}%</output></label><input type="range" id="dzr" min="0.5" max="3" step="0.1" value="${s.zoom}"></div><button class="gh" data-fit>${tr('Fit to column')}</button>
      ${typed ? `<div class="f"><label for="dfs">${tr('Font size')}</label><input type="range" id="dfs" min="12" max="28" value="${s.size}"></div><div class="f"><label for="dff">${tr('Font')}</label><select id="dff"><option value="serif">${tr('Serif')}</option><option value="sans" ${s.font === 'sans' ? 'selected' : ''}>${tr('Sans')}</option></select></div><div class="f"><label for="dfg">${tr('Line spacing')}</label><input type="range" id="dfg" min="1.2" max="2.2" step="0.1" value="${s.gap}"></div>` : `<p class="tip">${tr('A PDF keeps its own font. Use zoom to make it larger.')}</p>`}
      ${
        Marks.list().length
          ? `<h3>${tr('Highlights')}</h3><div id="dhl">${Marks.list()
              .map(
                (h, i) =>
                  `<button data-h="${i}"><i style="background:rgb(${(HL[h.c] || HL.yellow)[1]} / 0.7)"></i><span>${esc(h.text)}</span></button>`,
              )
              .join('')}</div>`
          : ''
      }<div class="btns"><button class="gh" data-open>${tr('Open another file')}</button><button class="gh" data-rm>${tr('Remove')}</button></div>`
      : `<p class="tip">${tr('Add a file to change how it looks.')}</p><button class="gh" data-open>${tr('Add a file')}</button>`;
    d.showPopover();
    under(d, at);
  }
  $('dset').oninput = (e) => {
    const s = v(),
      x = +e.target.value;
    if (e.target.id === 'dzr') return (zoom(x), ($('dz').textContent = Math.round(x * 100) + '%'));
    if (e.target.id === 'dfs') s.size = x;
    if (e.target.id === 'dfg') s.gap = x;
    if (e.target.id === 'dff') s.font = e.target.value;
    look();
    draftLab();
  };
  $('dset').onchange = (e) => {
    if (e.target.id === 'dp') $('pin').querySelectorAll('.pdfp')[Math.min(api.pages, Math.max(1, +e.target.value)) - 1]?.scrollIntoView();
  };
  $('dset').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.h) return ($('dset').hidePopover(), Marks.go(Marks.list()[b.dataset.h].at[0]));
    if ('fit' in b.dataset) return (zoom(1), ($('dzr').value = 1), ($('dz').textContent = '100%'));
    if ('rm' in b.dataset) {
      const old = lab.doc,
        sel = lab.sel,
        l = lab;
      if (old.file) (lab.trash ??= []).push(old.file);
      $('dset').hidePopover();
      lab.doc = null;
      lab.sel = null;
      touch();
      open();
      api.onselect?.();
      api.onfound?.();
      toast(tr('Removed the document'), () => {
        if (lab === l) ((lab.doc = old), (lab.sel = sel), touch(), open());
      });
    }
  };
  $('pin').addEventListener('click', (e) => e.target.closest('[data-src]') && Link.source(lab.doc.from));
  $('dh').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'pp') (step(-1), $('pp')?.focus());
    if (b.id === 'nx') (step(1), $('nx')?.focus());
    if (b.id === 'pd') list(b);
    if (b.id === 'ds') settings(b);
    if (b.id === 'df') Marks.find(!Marks.finding);
  };
  $('dh').onchange = (e) => {
    if (drawing) return;
    if (e.target.id === 'pn') jump(e.target.value);
    if (e.target.id === 'pq') (select(lab.sel.n, e.target.value), focus(true), $('pq').focus());
  };
  $('page').addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey && lab.doc) (e.preventDefault(), zoom(v().zoom + (e.deltaY < 0 ? 0.1 : -0.1)));
    },
    { passive: false },
  );
  $('dh').addEventListener('focusin', (e) => e.target.id === 'pn' && e.target.select());
  $('dh').onkeydown = (e) => {
    if (e.target.id === 'pn' && e.key === 'Enter') {
      e.preventDefault();
      jump(e.target.value);
      $('pn').focus();
    }
    if (e.target.id === 'pn' && /^Arrow(Up|Down)$/.test(e.key)) {
      e.preventDefault();
      step(e.key === 'ArrowDown' ? 1 : -1);
      $('pn').focus();
    }
  };

  /* a new file for this lab */
  async function take(f) {
    if (!f) return;
    const was = lab.doc?.file,
      pdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf',
      name = f.name.replace(/\.\w+$/, '');
    if (!pdf && !/\.(txt|md|tex)$/i.test(f.name)) return toast(tr('Choose a PDF, Markdown, LaTeX or text file.'));
    if (pdf) {
      const file = uid();
      (lab.trash ??= []).push(file);
      if (!(await Files.set('doc:' + file, new Uint8Array(await f.arrayBuffer()))))
        toast(tr('The file is open, but it could not be saved on this computer.'));
      lab.doc = { kind: 'pdf', name, file };
    } else lab.doc = { kind: 'text', name, text: untex(await f.text(), /\.tex$/i.test(f.name)).slice(0, 200000) };
    if (was) (lab.trash ??= []).push(was);
    lab.sel = null;
    touch();
    await open();
  }
  /* enough LaTeX to read a homework file */
  function untex(t, tex) {
    if (!tex) return t;
    t = (/\\begin\{document\}([\s\S]*?)(\\end\{document\}|$)/.exec(t)?.[1] ?? t).replace(/(^|[^\\])%.*$/gm, '$1');
    /* tables, figures and theorems, which proofs use */
    t = t
      .replace(/\\begin\{tabular\}\{[^{}]*\}([\s\S]*?)\\end\{tabular\}/g, (_, b) => {
        const rows = b
          .replace(/\\hline|\\(?:top|mid|bottom)rule/g, '')
          .split(/\\\\/)
          .filter((r) => r.trim())
          .map((r) =>
            r.split(/(?<!\\)&/).map((c) =>
              c
                .trim()
                .replace(/\s+/g, ' ')
                .replace(/\$[^$]+\$/g, (m) => m.replace(/\|/g, '\\vert ')),
            ),
          );
        return rows.length ? `\n\n${Blocks.text({ t: 'table', rows })}\n\n` : '';
      })
      .replace(/\\includegraphics(\[[^\]]*\])?\{([^}]*)\}/g, '[Figure: $2]')
      .replace(/\\caption\{([^}]*)\}/g, ' $1')
      .replace(/\\(?:begin|end)\{(?:figure|table|center)\*?\}(\[[^\]]*\])?|\\centering|\\label\{[^}]*\}/g, '\n\n')
      .replace(
        /\\begin\{(theorem|lemma|claim|proof|definition|corollary|proposition|remark|example)\*?\}(?:\[([^\]]*)\])?\s*/g,
        (_, k, n) => `\n\n**${k[0].toUpperCase() + k.slice(1)}${n ? ` (${n})` : ''}.** `,
      )
      .replace(/\\end\{(theorem|lemma|claim|proof|definition|corollary|proposition|remark|example)\*?\}/g, '\n\n')
      .replace(/\\\(([\s\S]+?)\\\)/g, '$$$1$$')
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => `$$${m.trim().replace(/\s*\n\s*/g, ' ')}$$`)
      .replace(/\\qed\b/g, '∎');
    const stack = [];
    let n = 0;
    return t
      .replace(
        /\\(begin|end)\{(enumerate|itemize|problem|exercise|question)\*?\}(\[[^\]]*\])?/g,
        (_, a, k) => `\n\n\u0002${a}:${k}\u0002\n\n`,
      )
      .replace(/\\maketitle|\\(?:new|clear)page|\\noindent|\\(?:big|med|small)skip/g, '')
      .split(/(\u0002\w+:\w+\u0002|\\item\b)/)
      .map((s) => {
        const m = /^\u0002(\w+):(\w+)\u0002$/.exec(s);
        if (m) {
          if (/problem|exercise|question/.test(m[2])) return m[1] === 'begin' ? `\n\nProblem ${++n}. ` : '\n\n';
          m[1] === 'begin' ? stack.push([m[2], 0]) : stack.pop();
          return '\n\n';
        }
        if (s === '\\item') {
          const q = stack.at(-1);
          if (!q) return '';
          q[1]++;
          const deep = stack.length > 1 || n > 0;
          return `\n\n${q[0] === 'itemize' ? '-' : deep ? `(${String.fromCharCode(96 + q[1])})` : q[1] + '.'} `;
        }
        return s;
      })
      .join('')
      .replace(/\\(?:sub)*section\*?\{([^}]*)\}/g, '\n\n## $1\n\n')
      .replace(/\\(?:textbf|textsc)\{([^}]*)\}/g, '**$1**')
      .replace(/\\(?:emph|textit)\{([^}]*)\}/g, '*$1*')
      .replace(/\\begin\{(?:equation|align|gather)\*?\}([\s\S]*?)\\end\{\w+\*?\}/g, (_, m) =>
        (/&|\\\\/.test(m) ? `$$\\begin{aligned}${m.trim()}\\end{aligned}$$` : `$$${m.trim()}$$`).replace(/\s*\n\s*/g, ' '),
      );
  }
  $('file').onchange = () => {
    const f = $('file').files[0];
    $('file').value = '';
    api.want?.(f);
  };
  const choose = (f) => {
    api.want = f;
    $('file').click();
  };
  document.addEventListener(
    'click',
    (e) => e.target.closest('[data-open]') && lab && ($('dset').matches(':popover-open') && $('dset').hidePopover(), choose(take)),
  );
  for (const t of ['dragover', 'drop'])
    $('doc').addEventListener(t, (e) => {
      e.preventDefault();
      if (t === 'drop') take(e.dataTransfer.files[0]);
    });

  /* clicking a problem in the document chooses it, and selecting text sends it to the assistant */
  const picked = () => {
    const q = selected($('page'));
    if (q) Marks.offer(q);
  };
  $('page').addEventListener('pointerup', (e) =>
    setTimeout(() => {
      if (!getSelection().isCollapsed) return picked();
      if (e.target.closest('button')) return;
      const h = Marks.hit(e);
      if (h) return Marks.open(h, { left: e.clientX, width: 0, top: e.clientY - 8, bottom: e.clientY + 8 });
      const at =
        anchors.length &&
        api.list.length &&
        anchors.findLastIndex((a) => {
          const r = (a.el || a.box).getBoundingClientRect();
          return (a.el ? r.top : r.top + a.y * r.height) <= e.clientY + 2;
        });
      const p = at >= 0 && api.list.find((x) => at >= x.line && at < x.end);
      const q = p && p.parts.find((x) => at >= x.line && at < x.end);
      if (p && (p.n !== lab.sel?.n || (q && q.n !== lab.sel.part))) select(p.n, q?.n || '', true);
    }),
  );
  $('page').addEventListener('keyup', (e) => e.shiftKey && picked());

  /* text of a problem or a part, short enough for one or two lines */
  function brief(s, most = 150) {
    s = s.replace(/\s+/g, ' ').trim();
    if (s.length <= most) return s;
    s = s.slice(0, most).replace(/\s\S*$/, '');
    if (s.split('$').length % 2 === 0) s = s.slice(0, s.lastIndexOf('$'));
    return s.trim() + '…';
  }
  return Object.assign(api, {
    brief,
    open,
    select,
    detect,
    choose,
    take,
    untex,
    zoomBy: (d) => zoom(d ? v().zoom + d : 1),
    problem: () => api.list.find((p) => p.n === lab.sel?.n) || null,
    /* the matching entry of the sample homework, which has prepared models, plans and proofs */
    sample: () => (lab.doc?.sample && lab.sel ? HOMEWORK.problems.find((p) => String(p.id) === lab.sel.n) : null) || null,
    /* the problem a place on the page belongs to */
    at([box]) {
      const el = Marks.boxes()[box],
        i = el ? anchors.findIndex((a) => a.el === el) : -1;
      return i < 0 ? api.problem() : api.list.find((p) => i >= p.line && i < p.end) || null;
    },
    label: (sel = lab.sel) => {
      const p = api.list.find((x) => x.n === sel?.n);
      return p
        ? api.found.numbered
          ? tr('Problem {n}', { n: p.n + (sel.part || '') })
          : `${p.title}${sel.part ? ` (${sel.part})` : ''}`
        : '';
    },
    text(sel = lab.sel) {
      const p = api.list.find((x) => x.n === sel?.n),
        q = p && sel.part && p.parts.find((x) => x.n === sel.part);
      if (p) return `${api.label(sel)}:\n${p.text.slice(0, 6000)}${q ? `\n\nThe student is on part (${q.n}).` : ''}`;
      if (lab.doc?.kind === 'pdf')
        return `The document has no problems that could be found. Page ${pageNow() + 1}:\n${(pageText[pageNow()] || '').slice(0, 5000)}`;
      return lab.doc
        ? `The document has no problems that could be found. It starts:\n${lab.doc.text.slice(0, 3000)}`
        : 'There is no document.';
    },
  });
})();
