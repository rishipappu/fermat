/* 2D and 3D models: a list of rows beside a graph, in the manner of a graphing calculator. */
const Model = (() => {
  let on,
    active = null,
    editing = false,
    wide = Keep.get('xp', true);
  const cur = () => on.models[on.at] || on.models[0];
  /* what the settings say about new graphs. Only what differs from the usual is kept in the graph */
  const usual = () => ({
    ...(!Prefs.get('grid') && { grid: false }),
    ...(Prefs.get('labels') && { labels: true }),
    ...(Prefs.get('deg') && { deg: true }),
  });
  const blank = (view) => ({ name: 'Blank', view, vars: {}, exprs: [], axes: { equal: view === '2d', ...usual() }, readout: [] });
  const fixed = (m) => (m.layers || []).some((l) => ['solid', 'graph', 'tilings', 'squares', 'lattice'].includes(l.type));
  const dim = (m) => (m.view === '3d' ? 3 : 2);
  if (window.MathfieldElement) {
    MathfieldElement.fontsDirectory = null;
    MathfieldElement.soundsDirectory = null;
    MathfieldElement.plonkSound = null;
    MathfieldElement.keypressSound = null;
  }

  const scene = new Scene($('cv'), {
    onchange(bad) {
      const m = cur(),
        lines = bad ? [bad] : (m.readout || []).map((r) => scene.fill(r)),
        text = lines.join(', ');
      if ($('ro').dataset.t !== text)
        (($('ro').dataset.t = text),
          ($('ro').innerHTML = lines
            .map((l) => `<span ${bad || /clash: [1-9]/.test(l) ? 'class="bad"' : ''}>${bad ? esc(l) : rich(Auto.line(l), true)}</span>`)
            .join('')));
      $('ro').hidden = !lines.length;
      $('cv').setAttribute(
        'aria-label',
        `${m.name === 'Blank' ? tr('My graph') : m.name}. ${lines.join('. ') || tr.n('{n} row', '{n} rows', (m.exprs || []).length)}`,
      );
      /* the corners slider stops at the corners this solid has */
      const l = m.layers?.find((x) => x.type === 'solid'),
        c = l && m.vars?.[l.cut],
        n = l && SOLIDS[scene.word(l.name)]?.length;
      if (c && n && c.max !== n) ((c.max = n), (c.v = Math.min(c.v, n)), scene.draw(), list());
    },
  });
  onLook.push(() => on && scene.draw());
  for (const f of ['16px KaTeX_Main', 'bold 16px KaTeX_Main', 'italic 16px KaTeX_Math'])
    document.fonts?.load(f).then(
      () => on && scene.draw(),
      () => {},
    );
  document.fonts?.ready.then(() => on && scene.draw());

  /* pressing a curve on the graph chooses its row */
  scene.onpick = (id) => {
    active = id;
    scene.on = id;
    light();
    $('tool').querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const EX = {
    2: [
      [tr('Equation'), 'y=x^2-3'],
      [tr('Circle'), 'x^2+y^2=9'],
      [tr('Sideways parabola'), 'x=y^2-4'],
      [tr('With sliders'), 'y=a\\sin(bx)'],
      [tr('Point'), '(2,3)'],
      [tr('Several points'), '(1,1),(2,4),(3,9)'],
      [tr('Polar rose'), 'r=4\\cos(3\\theta)'],
      [tr('Spiral'), 'r=\\frac{\\theta}{3}'],
      [tr('Vector, angle brackets'), '\\langle3,2\\rangle'],
      [tr('Vector, matrix'), '\\begin{bmatrix}-2\\\\4\\end{bmatrix}'],
      [tr('Matrix'), 'A=\\begin{bmatrix}2&1\\\\1&3\\end{bmatrix}'],
      [tr('Vector, i and j'), '3\\mathbf{i}-2\\mathbf{j}'],
      [tr('Vector field'), '\\langle-y,x\\rangle'],
      [tr('Vector field, i and j'), '\\sin(y)\\mathbf{i}+\\cos(x)\\mathbf{j}'],
      [tr('Parametric curve'), '(3\\cos t,2\\sin(2t))'],
      [tr('Sequence'), 'a_n=\\frac{n(n+1)}{2}'],
      [tr('Inequality'), 'y<x^2'],
      [tr('Disk'), 'x^2+y^2\\le9'],
      [tr('Strip'), '-1<x\\le2'],
      [tr('Region, two conditions'), 'y>x^2,y<4'],
      [tr('Limited to an interval'), 'y=x^2\\{0\\le x\\le2\\}'],
    ],
    3: [
      [tr('Surface'), 'z=x^2-y^2'],
      [tr('With sliders'), 'z=a\\sin x\\cos y'],
      [tr('Sphere'), 'x^2+y^2+z^2=9'],
      [tr('Plane'), 'x+y+z=3'],
      [tr('Spherical'), '\\rho=2+\\sin(3\\varphi)'],
      [tr('Cone, spherical'), '\\varphi=\\frac{\\pi}{6}'],
      [tr('Cylindrical'), 'r=1+\\frac{z^2}{4}'],
      [tr('Point'), '(1,2,3)'],
      [tr('Vector, angle brackets'), '\\langle2,-3,4\\rangle'],
      [tr('Vector, matrix'), '\\begin{bmatrix}3\\\\1\\\\2\\end{bmatrix}'],
      [tr('Matrix'), 'A=\\begin{bmatrix}1&0&2\\\\0&3&1\\\\2&1&0\\end{bmatrix}'],
      [tr('Vector, i, j and k'), '2\\mathbf{i}+3\\mathbf{j}-\\mathbf{k}'],
      [tr('Vector field'), '\\langle-y,x,1\\rangle'],
      [tr('Space curve'), '(3\\cos t,3\\sin t,\\frac{t}{2})'],
      [tr('Torus'), '((3+\\cos v)\\cos u,(3+\\cos v)\\sin u,\\sin v)'],
      [tr('Ball'), 'x^2+y^2+z^2\\le9'],
      [tr('Region, two conditions'), 'z>x^2+y^2,z<4'],
      [tr('Half space'), 'x+y+z<2'],
      [tr('Limited surface'), 'z=x^2-y^2\\{x^2+y^2<9\\}'],
    ],
  };
  /* ---- rows and sliders ----
     A slider is the row "a=2". Its limits and its value are in m.vars, and the row always says the same */
  const SUB = '₀₁₂₃₄₅₆₇₈₉',
    name = (k) => (GREEK[k[0]] || k[0]) + (k.length > 1 ? `_{${[...k.slice(1)].map((c) => SUB.indexOf(c)).join('')}}` : ''),
    said = (k, v) => `${name(k)}=${+(+v).toFixed(6)}`;
  const slider = (v = 1, k = '') =>
    /^[nmkN]$/.test(k) && Number.isInteger(v)
      ? { v, min: 0, max: Math.max(12, v), step: 1 }
      : { v, min: Math.min(-10, Math.floor(v)), max: Math.max(10, Math.ceil(v)), step: 0.1 };
  /* a row for every slider the model came with, and a value for every slider row */
  function sync(m) {
    if (fixed(m)) return;
    m.exprs ??= [];
    m.vars ??= {};
    let l = Rows.of(m);
    const has = new Set(l.filter((k) => k.type === 'slider').map((k) => k.key));
    for (const [k, x] of Object.entries(m.vars))
      if (!has.has(k) && !x.options && !x.own) (m.exprs.push({ id: uid(), latex: said(k, x.v) }), has.add(k));
    l = Rows.of(m);
    for (const k of l) if (k.type === 'slider') (m.vars[k.key] ??= slider(k.v, k.key)).own = true;
    for (const k of Object.keys(m.vars)) if (!m.vars[k].options && !has.has(k)) delete m.vars[k];
    m.exprs.forEach((x) => {
      x.id ??= uid();
      if (x.color === undefined && x.note === undefined) x.color = shade(m);
    });
  }
  const shade = (m) => {
    const n = PAL.map((_, i) => m.exprs.filter((x, k) => x.color === i && Rows.of(m)[k]?.type !== 'slider').length);
    return n.indexOf(Math.min(...n));
  };
  /* letters without a slider get one: at once for a model that is drawn for the student, by a button for a row they type */
  function letters(m, only) {
    const need = new Set();
    const look = (s) => {
      try {
        Formula.parse(String(s)).free.forEach((c) => need.add(c));
      } catch {}
    };
    Rows.of(m).forEach((k, i) => {
      if (!only || only === m.exprs[i].id) (k.miss || []).forEach((c) => need.add(c));
    });
    if (!only) {
      for (const r of Object.values(m.range || {})) r.forEach(look);
      for (const r of m.readout || []) for (const f of r.matchAll(/\{([^{}]+)\}/g)) look(f[1]);
      for (const x of m.exprs || []) {
        for (const r of Object.values(x.dom || {})) r.forEach(look);
        for (const k of ['from', 'to']) if (typeof x.opt?.[k] === 'string') look(x.opt[k]);
      }
    }
    return [...need].filter((c) => !(c in (m.vars || {})));
  }
  const give = (m, l, after) =>
    l.forEach((k) => {
      m.vars[k] = { ...slider(/^[nmN]$/.test(k) ? 3 : 1, k), own: true };
      const x = { id: uid(), latex: said(k, m.vars[k].v), color: 0 };
      after ? m.exprs.splice(++after.i, 0, x) : m.exprs.push(x);
    });
  function ready(m) {
    if (fixed(m)) return;
    sync(m);
    give(m, letters(m));
  }

  /* the axes follow the expressions until the reader sets them by hand */
  const follows = (m) => !fixed(m) && m.axes?.auto !== false && Rows.drawn(m).exprs.length > 0;
  function fit(m = cur()) {
    if (!follows(m)) return;
    const c = $('cv'),
      r = Fit(Rows.drawn(m), c.clientHeight / Math.max(1, c.clientWidth) || 0.6),
      a = (m.axes ??= {});
    if (!r) return;
    m.range = r.range;
    if (m.view !== '3d') ((a.equal = r.equal), (a.cy = r.cy));
    if (m.cam) Object.assign(m.cam, { zoom: 1, px: 0, py: 0 });
    if (on && m === cur()) glide(m);
  }
  /* the picture moves to its new axes instead of jumping there */
  let frame = 0;
  function glide(m) {
    cancelAnimationFrame(frame);
    const from = scene.m === m && scene.win && copy(scene.win),
      to = m.range,
      t0 = performance.now();
    if (!from || Prefs.calm() || document.hidden) return scene.draw();
    scene.range = to;
    scene.now();
    const end = copy(scene.win || {}),
      keys = Object.keys(end).filter((k) => from[k]);
    const step = (now) => {
      const k = 1 - (1 - Math.min(1, Math.max(0, now - t0) / 260)) ** 3;
      if (scene.m !== m || k >= 1) {
        scene.range = null;
        return scene.draw();
      }
      scene.range = Object.fromEntries(keys.map((q) => [q, from[q].map((v, i) => v + (end[q][i] - v) * k)]));
      scene.touch();
      scene.now();
      frame = requestAnimationFrame(step);
    };
    step(t0);
  }
  function add(latex, m = cur()) {
    const k = Rows.of({ ...m, exprs: [...(m.exprs || []), { latex }] }).at(-1);
    if (k.bad) throw Error(k.bad);
    if (k.type === 'slider' && m.vars[k.key]) return (put(k.key, k.v), k);
    m.exprs = m.exprs.filter((x) => x.latex?.trim() || x.note !== undefined || x.table);
    m.exprs.push({ id: uid(), latex, color: shade(m) });
    ready(m);
    return k;
  }

  /* ---- undo ---- */
  const past = new WeakMap(),
    shot = (m) => JSON.stringify({ exprs: m.exprs, vars: m.vars, axes: m.axes, range: m.range });
  const book = (m) => {
    if (!past.has(m)) past.set(m, { l: [shot(m)], at: 0 });
    return past.get(m);
  };
  let markT;
  function mark(now) {
    if (!on) return;
    const m = cur();
    clearTimeout(markT);
    const go = () => {
      const h = book(m),
        s = shot(m);
      if (s !== h.l[h.at]) (h.l.splice(h.at + 1, 1e9, s), h.l.length > 120 && h.l.shift(), (h.at = h.l.length - 1));
      if (on && cur() === m) buttons();
    };
    now ? go() : (markT = setTimeout(go, 350));
  }
  function back(d) {
    flush();
    mark(true);
    const m = cur(),
      h = book(m);
    if (!h.l[h.at + d]) return;
    h.at += d;
    const o = JSON.parse(h.l[h.at]);
    for (const k of ['exprs', 'vars', 'axes', 'range']) o[k] === undefined ? delete m[k] : (m[k] = o[k]);
    stop();
    list();
    scene.draw();
    touch();
  }
  const buttons = () => {
    const h = book(cur());
    $('xt').querySelector('[data-t=undo]').disabled = h.at < 1;
    $('xt').querySelector('[data-t=redo]').disabled = h.at > h.l.length - 2;
  };
  const did = () => {
    touch();
    mark();
    scene.draw();
  };

  /* ---- playing a slider back and forth ---- */
  const playing = new Map(),
    stop = () => {
      playing.forEach(clearInterval);
      playing.clear();
    };
  function put(k, val, quiet) {
    const m = cur(),
      x = m.vars?.[k];
    if (!x) return false;
    if (x.options) {
      if (!x.options.includes(val)) return false;
      x.v = val;
    } else {
      if (val === '' || !isFinite(+val)) return false;
      val = +val;
      if (fixed(m)) val = Math.min(x.max, Math.max(x.min, val));
      else ((x.min = Math.min(x.min, val)), (x.max = Math.max(x.max, val)));
      x.v = +(Number.isInteger(x.step) ? Math.round(val) : val).toFixed(6);
      const i = Rows.of(m).findIndex((r) => r.type === 'slider' && r.key === k);
      if (i >= 0) {
        const e = m.exprs[i],
          f = $('tool').querySelector(`[data-id="${e.id}"] math-field`);
        e.latex = said(k, x.v);
        if (f && !quiet) f.setValue ? f.setValue(e.latex, { silenceNotifications: true }) : (f.value = e.latex);
      }
    }
    const r = $('r-' + k),
      n = $('n-' + k);
    if (r) ((r.min = x.min), (r.max = x.max), (r.value = x.v));
    if (n && document.activeElement !== n) n.value = x.v;
    scene.touch();
    values();
    scene.draw();
    touch();
    mark();
    return true;
  }
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    STOP = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>',
    WAVE = '<svg viewBox="0 0 24 24"><path d="M3 12c3-9 6-9 9 0s6 9 9 0"/></svg>';
  function toggle(k, b) {
    const x = cur().vars[k];
    if (playing.has(k)) (clearInterval(playing.get(k)), playing.delete(k));
    else {
      let d = 1;
      const steps = Math.round((x.max - x.min) / x.step),
        jump = x.step * Math.max(1, Math.round(steps / 120));
      playing.set(
        k,
        setInterval(
          () => {
            if (x.v + d * jump > x.max + 1e-9 || x.v + d * jump < x.min - 1e-9) d = -d;
            put(k, x.v + d * jump);
          },
          steps > 40 ? 45 : 650,
        ),
      );
    }
    b.innerHTML = playing.has(k) ? STOP : PLAY;
    b.ariaLabel = (playing.has(k) ? 'Stop ' : 'Play ') + k;
  }

  /* ---- the list ---- */
  let fitT;
  const num = (x) => (typeof x === 'number' ? +x.toPrecision(4) : x);
  function axes(m) {
    const a = (m.axes ??= {}),
      three = m.view === '3d',
      w = scene.win || {},
      types = new Set(Rows.of(m).map((k) => k.r?.type || ''));
    types.delete('');
    const range = (k) =>
      w[k]
        ? `<div class="f"><span>${tr('{letter} axis', { letter: letter(k) })}</span><span><input type="number" step="any" data-r="${k}0" aria-label="${tr('{name} from', { name: k })}" value="${num(w[k][0])}"> ${tr('to')} <input type="number" step="any" data-r="${k}1" aria-label="${tr('{name} to', { name: k })}" value="${num(w[k][1])}"></span></div>`
        : '';
    const tick = (k) =>
      `<div class="f"><label for="t${k}">${tr('{letter} tick every', { letter: letter(k) })}</label><input type="number" min="0" step="any" id="t${k}" data-a="t${k}" value="${a['t' + k] || ''}" placeholder="${tr('Auto')}"></div>`;
    const check = (k, t, d = true) =>
      `<label class="ck"><input type="checkbox" data-a="${k}" ${(a[k] ?? d) ? 'checked' : ''}> ${t}</label>`;
    return `<h2>${tr('Graph settings')}</h2><div id="ax">${['x', 'y', ...(three ? ['z'] : [])].map(range).join('')}${['x', 'y', ...(three ? ['z'] : [])].map(tick).join('')}
      ${fixed(m) ? '' : check('auto', tr('Fit the axes to the expressions'))}${check('grid', tr('Grid'))}${three ? '' : check('minor', tr('Fainter lines between'))}${check('nums', tr('Numbers on the axes'))}${three ? check('mesh', tr('Lines on surfaces')) : check('ticks', tr('Tick marks')) + check('equal', tr('Same scale on both axes'), false) + check('polar', tr('Polar grid'), types.size > 0 && [...types].every((t) => t === 'polar'))}
      ${check('labels', tr('Labels on the graph'), false)}${fixed(m) ? '' : check('deg', tr('Angles in degrees'), false)}
      ${types.has('field') ? `<div class="f"><label for="ad">${tr('Arrows')}</label><input type="range" id="ad" data-a="density" min="8" max="${three ? 26 : 36}" value="${a.density || 16}"></div>` : ''}
      ${three && ['surface', 'param', 'implicit3'].some((t) => types.has(t)) ? `<div class="f"><label for="ao">${tr('Opacity')}</label><input type="range" id="ao" data-a="opacity" min="0.2" max="1" step="0.05" value="${a.opacity || 1}"></div>` : ''}
      <button class="gh" data-do="axreset">${tr('Reset axes')}</button></div>`;
  }
  const nice = (d) => String(d).replace(/\bpi\b/g, 'π');
  const quiet = (f) => {
    const go = () => {
      try {
        f.menuItems = [];
        f.mathVirtualKeyboardPolicy = 'manual';
        f.smartFence = true;
      } catch {}
    };
    go();
    f.addEventListener('mount', go, { once: true });
  };
  /* what stands under an expression: a problem with it, letters it needs, its value or its limits */
  /* a matrix that is written out says its size, and can grow and shrink */
  function sizes(x) {
    const o = Matrix.only(x.latex || '');
    if (!o || o.r > Matrix.MOST || o.c > Matrix.MOST) return '';
    const step = (k, n, [what, less, more]) =>
      `<span class="mxs"><button data-mx="${k}-1" aria-label="${less}" title="${less}" ${n < 2 ? 'disabled' : ''}>−</button>${what}<button data-mx="${k}1" aria-label="${more}" title="${more}" ${n >= Matrix.MOST ? 'disabled' : ''}>+</button></span>`;
    return `<div class="mx">${step('r', o.r, [tr.n('<b>{n}</b> row', '<b>{n}</b> rows', o.r), tr('Remove a row'), tr('Add a row')])}${step('c', o.c, [tr.n('<b>{n}</b> column', '<b>{n}</b> columns', o.c), tr('Remove a column'), tr('Add a column')])}</div>`;
  }
  const answer = (k, m) => {
    try {
      const a = k.M.at(Object.fromEntries(Object.entries(m.vars || {}).map(([q, v]) => [q, v.v])));
      return a.flat().every(isFinite) ? texHtml(Matrix.tex(a)) : tr('undefined');
    } catch {
      return tr('undefined');
    }
  };
  const isBlank = (bad) => [tr('Fill in the empty box'), tr('Fill in the empty boxes')].includes(bad);
  const under0 = (x, k) => (k.bad || !x.latex ? '' : sizes(x)) + under1(x, k);
  function under1(x, k) {
    if (k.bad && Matrix.only(x.latex)) return `${sizes(x)}<p class="${isBlank(k.bad) ? '' : 'bad'}">${esc(k.bad)}.</p>`;
    if (k.bad) return x.latex.trim() ? `<p class="bad">${esc(k.bad)}.</p>` : '';
    if (k.miss?.length)
      return `<p class="adds">${tr('add slider:')}${[...k.miss, ...(k.miss.length > 1 ? ['all'] : [])].map((c) => `<button data-add="${esc(c)}">${c === 'all' ? tr('all') : letter(c)}</button>`).join('')}</p>`;
    if (k.type === 'value') {
      const v = Rows.value(k, cur());
      return `<output>= ${v === null ? tr('undefined') : esc(show(+v.toPrecision(10)))}</output>`;
    }
    if (k.type === 'matrix') return k.one ? '' : `<output class="mxo">= <span>${answer(k, cur())}</span></output>`;
    if (!k.r) return '';
    const dom = k.r.dom && { ...k.r.dom, ...x.dom },
      sq = k.r.type === 'points' && { from: x.opt?.from ?? 0, to: x.opt?.to ?? 12 };
    return (
      (dom
        ? Object.entries(dom)
            .map(
              ([q, d]) =>
                `<span class="dm"><input data-d="${q}0" aria-label="${tr('{name} from', { name: q })}" value="${esc(nice(d[0]))}"> ≤ ${letter(q)} ≤ <input data-d="${q}1" aria-label="${tr('{name} to', { name: q })}" value="${esc(nice(d[1]))}"></span>`,
            )
            .join('')
        : '') +
      (sq
        ? `<span class="dm"><input data-q="from" aria-label="${tr('from')}" value="${sq.from}"> ≤ ${letter(k.r.var)} ≤ <input data-q="to" aria-label="${tr('to')}" value="${sq.to}"></span>`
        : '')
    );
  }
  const bounds = (k, x) =>
    `<div class="sl"><input data-lim="min" data-of="${k}" aria-label="${tr('{name}, lowest', { name: k })}" value="${x.min}"><input type="range" id="r-${k}" data-k="${k}" aria-label="${esc(x.label || k)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${x.v}"><input data-lim="max" data-of="${k}" aria-label="${tr('{name}, highest', { name: k })}" value="${x.max}"><span class="stp">${tr('Step')} <input data-lim="step" data-of="${k}" aria-label="${tr('{name}, step', { name: k })}" value="${x.step}"></span></div>`;
  const table = (t) =>
    `<div class="tb"><table><thead><tr>${t.h.map((h) => `<th scope="col">${letter(h)}</th>`).join('')}</tr></thead><tbody>${[...t.r, t.h.map(() => '')].map((r, i) => `<tr>${t.h.map((h, j) => `<td><input data-cell="${i},${j}" aria-label="${tr('{name}, row {n}', { name: h, n: i + 1 })}" value="${esc(r[j] ?? '')}" autocomplete="off"></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  function row(x, i, k) {
    const m = cur(),
      v = k.type === 'slider' && m.vars[k.key],
      draws = k.r || k.rs?.length || k.bad || k.type === 'empty' || k.type === 'table';
    const left = v
      ? `<button class="pl" data-play="${k.key}" aria-label="${playing.has(k.key) ? tr('Stop {name}', { name: k.key }) : tr('Play {name}', { name: k.key })}" title="${playing.has(k.key) ? tr('Stop') : tr('Play')}">${playing.has(k.key) ? STOP : PLAY}</button>`
      : k.type === 'note'
        ? '<span class="nq">“</span>'
        : k.type === 'empty'
          ? ''
          : k.bad && x.latex.trim() && !isBlank(k.bad)
            ? `<span class="wn" title="${esc(k.bad)}">!</span>`
            : draws
              ? `<button class="sw ${x.hide ? 'off' : ''}" style="--c:${PAL[x.color % PAL.length]}" data-do="${editing ? 'color' : 'hide'}" aria-pressed="${!x.hide}" aria-label="${editing ? tr('Color and style of row {n}', { n: i + 1 }) : tr('Show row {n}', { n: i + 1 })}" title="${editing ? tr('Color and style') : x.hide ? tr('Show') : tr('Hide')}">${WAVE}</button>`
              : '';
    const body =
      k.type === 'note'
        ? `<textarea data-note rows="1" aria-label="${tr('Note')}" placeholder="${tr('Note')}">${esc(x.note)}</textarea>`
        : x.table
          ? table(x.table) + `<div class="ud">${k.bad ? under0(x, k) : ''}</div>`
          : `<math-field aria-label="${tr('Row {n}', { n: i + 1 })}">${esc(x.latex)}</math-field><div class="ud">${v ? `${v.label ? `<small>${esc(v.label)}</small>` : ''}${bounds(k.key, v)}` : under0(x, k)}</div>`;
    return `<div class="x ${x.id === active ? 'on' : ''} ${v ? 'isv' : ''}" data-id="${x.id}"><div class="lc"><small>${i + 1}</small>${left}</div><div class="bd">${body}</div><div class="rc"><button class="ib" data-do="rm" aria-label="${tr('Remove row {n}', { n: i + 1 })}" title="${tr('Remove')}">${CROSS}</button>${editing && k.type !== 'note' ? '<button class="ib" data-do="dup" aria-label="Duplicate" title="Duplicate"><svg viewBox="0 0 24 24"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg></button>' : ''}</div></div>`;
  }
  function list() {
    const m = cur(),
      el = $('tool'),
      top = el.scrollTop;
    if (fixed(m)) {
      el.innerHTML = `<div class="fx"><h2>${esc(m.name)}</h2>${Object.entries(m.vars || {})
        .map(([k, x]) =>
          x.options
            ? `<div class="var"><label for="s-${k}">${esc(x.label || k)}</label><select id="s-${k}" data-k="${k}">${x.options.map((o) => `<option ${o === x.v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`
            : `<div class="var"><label for="n-${k}"><i>${letter(k)}</i>${esc(x.label || '')}</label><input type="number" id="n-${k}" data-k="${k}" value="${x.v}" step="${x.step}"><button data-play="${k}" class="ib" aria-label="${tr('Play {k}', { k })}" title="${tr('Play')}">${playing.has(k) ? STOP : PLAY}</button><input type="range" id="r-${k}" data-k="${k}" aria-label="${esc(x.label || k)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${x.v}"></div>`,
        )
        .join('')}<button class="lk" data-do="rv">${tr('Reset')}</button></div>`;
    } else {
      const l = Rows.of(m);
      el.innerHTML = `${m.exprs.map((x, i) => row(x, i, l[i])).join('')}<button class="x ghost" data-do="next" aria-label="${tr('Add row {x}', { x: m.exprs.length + 1 })}"><span class="lc"><small>${m.exprs.length + 1}</small></span></button>`;
      el.classList.toggle('edit', editing);
    }
    el.querySelectorAll('math-field').forEach(quiet);
    el.scrollTop = top;
    $('xt').querySelector('[data-t=edit]').setAttribute('aria-pressed', editing);
    for (const b of $('xt').querySelectorAll('[data-t=plus],[data-t=undo],[data-t=redo],[data-t=edit]')) b.hidden = fixed(m);
    $('kb').hidden = fixed(m);
    if (!$('gs').hidden) $('gs').innerHTML = axes(m);
    buttons();
  }
  const light = () =>
    $('tool')
      .querySelectorAll('.x[data-id]')
      .forEach((e) => e.classList.toggle('on', e.dataset.id === active));
  /* the values of rows such as b=2a, which change with the sliders */
  function values() {
    const m = cur();
    if (fixed(m)) return;
    Rows.of(m).forEach((k, i) => {
      if (k.type === 'value' && !k.miss?.length) {
        const o = $('tool').querySelector(`[data-id="${m.exprs[i].id}"] output`),
          v = Rows.value(k, m);
        if (o) o.textContent = '= ' + (v === null ? tr('undefined') : show(+v.toPrecision(10)));
      }
      if (k.type === 'matrix' && !k.one && !k.miss?.length) {
        const o = $('tool').querySelector(`[data-id="${m.exprs[i].id}"] output span`);
        if (o) o.innerHTML = answer(k, m);
      }
    });
  }
  const rowOf = (e) => {
    const d = e.target.closest?.('.x[data-id]');
    return d && cur().exprs.find((x) => x.id === d.dataset.id);
  };
  /* a new field needs a moment before it takes keys */
  function focus(id, end = true, n = 0) {
    const e = $('tool').querySelector(`[data-id="${id}"]`),
      f = e?.querySelector('math-field, textarea, .tb input');
    if (!f) return;
    if (document.activeElement !== f) {
      f.focus();
      if (f.executeCommand && !n)
        try {
          f.executeCommand(end ? 'moveToMathfieldEnd' : 'moveToMathfieldStart');
        } catch {}
    }
    if (document.activeElement !== f && n < 8) return void setTimeout(focus, 40, id, end, n + 1);
    e.scrollIntoView({ block: 'nearest' });
  }
  /* a math field reports what was typed a moment later, so the list is brought up to date before it is drawn again */
  function flush() {
    const m = cur();
    if (fixed(m)) return;
    let was = false;
    for (const f of $('tool').querySelectorAll('math-field')) {
      const x = m.exprs.find((o) => o.id === f.closest('.x').dataset.id);
      if (x && x.id === active && f.value !== x.latex) ((x.latex = f.value), (was = true));
    }
    if (!was) return;
    Rows.of(m).forEach((k) => {
      const v = k.type === 'slider' && m.vars[k.key];
      if (v) ((v.v = k.v), (v.min = Math.min(v.min, k.v)), (v.max = Math.max(v.max, k.v)));
    });
    sync(m);
    clearTimeout(fitT);
    fitT = setTimeout(() => on && cur() === m && fit(m), 500);
  }
  function insert(x, at = cur().exprs.length) {
    flush();
    const m = cur();
    m.exprs.splice(at, 0, { id: uid(), ...(x.note === undefined && { color: shade(m) }), ...x });
    active = m.exprs[at].id;
    App.note('');
    list();
    focus(active);
    did();
    return m.exprs[at];
  }
  function next(id = active) {
    flush();
    const m = cur(),
      i = m.exprs.findIndex((x) => x.id === id),
      n = m.exprs[i + 1];
    n && n.latex !== undefined && !n.latex.trim() && !n.table ? focus(n.id) : insert({ latex: '' }, i < 0 ? m.exprs.length : i + 1);
  }
  function remove(x, to) {
    flush();
    const m = cur(),
      i = m.exprs.indexOf(x),
      k = Rows.of(m)[i];
    if (k.type === 'slider' && playing.has(k.key)) (clearInterval(playing.get(k.key)), playing.delete(k.key));
    m.exprs.splice(i, 1);
    sync(m);
    const n = m.exprs[to ? i - 1 : i] || m.exprs[i - 1] || m.exprs[0];
    list();
    fit(m);
    did();
    mark(true);
    if (n) focus(n.id);
    else insert({ latex: '' });
  }

  /* ---- typing and pressing in the list, and in the settings of the graph ---- */
  function input(e) {
    const m = cur(),
      t = e.target,
      x = rowOf(e),
      d = t.dataset,
      a = (m.axes ??= {});
    if (d.k) return put(d.k, t.value);
    if (x && t.tagName === 'MATH-FIELD') {
      const old = Rows.of(m)[m.exprs.indexOf(x)];
      x.latex = t.value;
      const k = Rows.of(m)[m.exprs.indexOf(x)];
      if (k.type === 'slider') {
        const v = m.vars[k.key];
        if (v) ((v.v = k.v), (v.min = Math.min(v.min, k.v)), (v.max = Math.max(v.max, k.v)));
      }
      sync(m);
      App.note('');
      redo(x, old.type === k.type && old.key === k.key && !!old.bad === !!k.bad);
      others(x);
      clearTimeout(fitT);
      if (!k.bad) fitT = setTimeout(() => on && cur() === m && fit(m), 500);
    } else if (x && 'note' in d) x.note = t.value;
    else if (x && d.cell) {
      const [i, j] = d.cell.split(',').map(Number),
        r = x.table.r;
      while (r.length <= i) r.push(x.table.h.map(() => ''));
      r[i][j] = t.value;
      while (r.length && r.at(-1).every((c) => !String(c).trim())) r.pop();
      if (i === t.closest('tbody').rows.length - 1 && t.value.trim())
        t.closest('tbody').insertAdjacentHTML(
          'beforeend',
          `<tr>${x.table.h.map((h, q) => `<td><input data-cell="${i + 1},${q}" aria-label="${tr('{h}, row {x}', { h, x: i + 2 })}" autocomplete="off"></td>`).join('')}</tr>`,
        );
      redo(x, true);
      clearTimeout(fitT);
      fitT = setTimeout(() => on && cur() === m && fit(m), 600);
    } else if (x && d.d) {
      const k = d.d.slice(0, -1),
        n = +d.d.at(-1),
        dom = Rows.of(m)[m.exprs.indexOf(x)].r?.dom?.[k];
      try {
        Formula.parse(t.value);
      } catch {
        return;
      }
      ((x.dom ??= {})[k] ??= [...dom])[n] = t.value;
      give(m, letters(m));
    } else if (x && d.q) {
      try {
        Formula.parse(t.value);
      } catch {
        return;
      }
      (x.opt ??= {})[d.q] = isFinite(+t.value) ? +t.value : t.value;
    } else if (d.a) a[d.a] = t.type === 'checkbox' ? t.checked : t.value === '' ? undefined : +t.value;
    else return;
    scene.touch();
    did();
  }
  /* what stands beside and under one row, without touching the field that is being typed in */
  function redo(x, same) {
    const m = cur(),
      i = m.exprs.indexOf(x),
      k = Rows.of(m)[i],
      e = $('tool').querySelector(`[data-id="${x.id}"]`);
    if (!e) return;
    const t = document.createElement('div');
    t.innerHTML = row(x, i, k);
    const n = t.firstElementChild;
    if (!same || k.type !== 'slider') e.querySelector('.ud').replaceWith(n.querySelector('.ud'));
    else for (const q of ['min', 'max']) e.querySelector(`[data-lim=${q}]`).value = m.vars[k.key][q];
    if (same && k.type === 'slider')
      Object.assign($('r-' + k.key), { min: m.vars[k.key].min, max: m.vars[k.key].max, value: m.vars[k.key].v });
    e.querySelector('.lc').replaceWith(n.querySelector('.lc'));
    e.classList.toggle('isv', k.type === 'slider');
  }
  function others(x) {
    const m = cur();
    for (const o of m.exprs)
      if (o !== x && o.note === undefined && !o.table && Rows.of(m)[m.exprs.indexOf(o)].type !== 'slider') redo(o, true);
  }
  function change(e) {
    const m = cur(),
      t = e.target,
      d = t.dataset;
    if (d.lim) {
      const x = m.vars[d.of],
        v = +t.value,
        n = { min: x.min, max: x.max, step: x.step, [d.lim]: v };
      if (!isFinite(v) || n.max <= n.min || n.step <= 0)
        return (
          (t.value = x[d.lim]),
          toast(d.lim === 'step' ? tr('The step must be larger than 0.') : tr('The highest value must be larger than the lowest.'))
        );
      Object.assign(x, n);
      const r = $('r-' + d.of);
      ((r.min = x.min), (r.max = x.max), (r.step = x.step));
      return (put(d.of, Math.min(x.max, Math.max(x.min, x.v))), did());
    }
    if (d.r) {
      const k = d.r[0],
        w = scene.win,
        el = (i) => $('ax').querySelector(`[data-r="${k}${i}"]`),
        r = [+el(0).value, +el(1).value];
      if (!r.every(isFinite) || r[1] <= r[0]) return toast(tr('The second number must be larger.'));
      (m.axes ??= {}).auto = false;
      m.range = { ...(m.view === '3d' ? { x: w.x, y: w.y, z: w.z } : { x: w.x, ...(m.axes.equal ? {} : { y: w.y }) }), ...m.range, [k]: r };
      if (m.view !== '3d') {
        for (const q of ['x', 'y']) if (q !== k) m.range[q] = [...w[q]];
        if (k === 'y') m.axes.equal = false;
        else if (m.axes.equal) delete m.range.y;
        Object.assign(scene.view, { zoom: 1, px: 0, py: 0 });
      }
      scene.now();
      $('gs').innerHTML = axes(m);
      return did();
    }
    if (d.a === 'equal') {
      m.axes.own = true;
      if (m.axes.auto !== false) fit(m);
      else if (t.checked && m.range?.y) (delete m.range.y, scene.draw());
    }
    /* the limits of an angle belong to the unit it was in */
    if (d.a === 'deg') (m.exprs.forEach((x) => delete x.dom), fit(m), ready(m), list(), chips(), scene.draw(), mark());
    if (d.a === 'auto' && t.checked) fit(m);
    if (t.type === 'number' && d.k) t.value = m.vars[d.k].v;
  }
  function click(e) {
    const b = e.target.closest('button'),
      m = cur(),
      x = rowOf(e);
    if (!b) return;
    flush();
    if (b.dataset.play) return toggle(b.dataset.play, b);
    if (b.dataset.add) {
      const i = m.exprs.indexOf(x),
        l = b.dataset.add === 'all' ? Rows.of(m)[i].miss : [b.dataset.add];
      give(m, l, { i });
      sync(m);
      list();
      fit(m);
      focus(x.id);
      return did();
    }
    if (b.dataset.mx) {
      const o = Matrix.only(x.latex),
        d = +b.dataset.mx.slice(1),
        r = o.r + (b.dataset.mx[0] === 'r' ? d : 0),
        c = o.c + (b.dataset.mx[0] === 'c' ? d : 0);
      x.latex = Matrix.resize(x.latex, clamp(r, 1, Matrix.MOST), clamp(c, 1, Matrix.MOST));
      active = scene.on = x.id;
      list();
      $('tool').querySelector(`[data-id="${x.id}"] [data-mx="${b.dataset.mx}"]:enabled`)?.focus();
      fit(m);
      return did();
    }
    const d = b.dataset.do;
    if (d === 'next') return next(m.exprs.at(-1)?.id);
    if (d === 'axreset') {
      m.axes = { equal: m.view === '2d' };
      delete m.range;
      scene.reset();
      fit(m);
      scene.now();
      $('gs').innerHTML = axes(m);
      return did();
    }
    if (d === 'rv') {
      const from = on.origin?.[m.name];
      stop();
      for (const [k, q] of Object.entries(m.vars)) q.v = from?.[k] ?? (q.options ? q.options[0] : Math.min(q.max, Math.max(q.min, 1)));
      list();
      return did();
    }
    if (d === 'hide') {
      x.hide = !x.hide;
      redo(x, true);
      return did();
    }
    if (d === 'color') return styles(b, x);
    if (d === 'dup') {
      const c = copy(x);
      delete c.id;
      return void insert(c, m.exprs.indexOf(x) + 1);
    }
    if (d === 'rm') return remove(x);
  }
  /* color and line style */
  function styles(b, x) {
    const p = $('plist'),
      D = [tr('Solid'), tr('Dashed'), tr('Dotted'), tr('Long and short')];
    p.innerHTML = `<div class="cols" role="group" aria-label="${tr('Color')}">${PAL.map((c, i) => `<button class="dot" style="--c:${c}" data-c="${i}" aria-label="${tr('Color {n}', { n: i + 1 })}" aria-pressed="${x.color === i}"></button>`).join('')}</div>${D.map((t, i) => `<button data-l="${i}" ${(x.dash ?? 0) === i ? 'aria-current="true"' : ''}>${t}</button>`).join('')}<button data-l="hide">${x.hide ? tr('Show') : tr('Hide')}</button>`;
    p.showPopover();
    under(p, b);
    p.dataset.for = 'style';
    styled = (d) => {
      if (d.c) x.color = +d.c;
      else if (d.l === 'hide') x.hide = !x.hide;
      else x.dash = +d.l;
      redo(x, true);
      did();
      if (!d.c) p.hidePopover();
      else p.querySelectorAll('.dot').forEach((q) => q.setAttribute('aria-pressed', q.dataset.c === d.c));
    };
  }
  let styled = null;
  $('plist').addEventListener(
    'click',
    (e) => {
      const b = e.target.closest('button');
      if (b && styled && (b.dataset.c || b.dataset.l)) (e.stopImmediatePropagation(), styled(b.dataset));
    },
    true,
  );

  const T = $('tool'),
    G = $('gs');
  for (const el of [T, G]) {
    el.addEventListener('input', input);
    el.addEventListener('change', change);
    el.addEventListener('click', click);
  }
  T.addEventListener('contextmenu', (e) => {
    const b = e.target.closest('.sw');
    if (b) (e.preventDefault(), styles(b, rowOf(e)));
  });
  /* holding the colored circle opens its styles, as well as the gear above the list */
  T.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.sw');
    if (!b) return;
    const x = rowOf(e),
      t = setTimeout(() => {
        held = true;
        styles(b, x);
      }, 500);
    let held = false;
    const up = () => {
      clearTimeout(t);
      if (held) T.addEventListener('click', (c) => (c.stopImmediatePropagation(), c.preventDefault()), { capture: true, once: true });
    };
    b.addEventListener('pointerup', up, { once: true });
    b.addEventListener('pointerleave', () => clearTimeout(t), { once: true });
  });
  T.addEventListener('focusin', (e) => {
    const x = rowOf(e);
    if (!x || x.id === active) return;
    active = scene.on = x.id;
    light();
    scene.draw();
  });
  T.addEventListener(
    'keydown',
    (e) => {
      const t = e.target,
        x = rowOf(e);
      if (!x || e.isComposing) return;
      const m = cur(),
        empty = t.tagName === 'MATH-FIELD' ? !t.value.trim() : 'note' in t.dataset ? !t.value : false;
      if (t.dataset.cell) {
        const [i, j] = t.dataset.cell.split(',').map(Number),
          to = (a, b) => T.querySelector(`[data-id="${x.id}"] [data-cell="${a},${b}"]`)?.focus();
        if (e.key === 'Enter' || e.key === 'ArrowDown') (e.preventDefault(), to(i + 1, j));
        if (e.key === 'ArrowUp') (e.preventDefault(), to(i - 1, j));
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && t.mode !== 'latex')
        (e.preventDefault(), e.stopPropagation(), 'lim' in t.dataset ? t.blur() : next(x.id));
      else if (e.key === 'Backspace' && empty && m.exprs.length > 1) (e.preventDefault(), e.stopPropagation(), remove(x, true));
    },
    true,
  );
  T.addEventListener('move-out', (e) => {
    const m = cur(),
      i = m.exprs.indexOf(rowOf(e)),
      d = { upward: -1, downward: 1 }[e.detail.direction];
    if (!d) return;
    e.preventDefault();
    const n = m.exprs[i + d];
    if (n) focus(n.id);
  });
  addEventListener(
    'keydown',
    (e) => {
      if (!on || !(e.ctrlKey || e.metaKey) || !$('m-model').contains(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' || k === 'y') (e.preventDefault(), e.stopImmediatePropagation(), back(k === 'y' || e.shiftKey ? 1 : -1));
    },
    true,
  );

  /* a matrix of any size: the pointer marks how large on the squares, or the two numbers say it */
  function matrix(at) {
    const p = $('plist'),
      N = Matrix.MOST;
    p.innerHTML = `<form class="mxp"><b>${tr('Add a matrix')}</b><div class="mxg" aria-hidden="true">${Array.from({ length: N * N }, (_, i) => `<button type="button" tabindex="-1" data-at="${Math.floor(i / N) + 1},${(i % N) + 1}"></button>`).join('')}</div>
      <div class="mxn"><label>${tr('Rows')} <input name="r" type="number" min="1" max="${N}" value="2"></label><span aria-hidden="true">×</span><label>${tr('Columns')} <input name="c" type="number" min="1" max="${N}" value="2"></label><button class="pri">${tr('Add')}</button></div></form>`;
    p.dataset.for = 'matrix';
    styled = null;
    const f = p.firstElementChild,
      mark = (r, c) => {
        for (const q of f.querySelectorAll('[data-at]')) {
          const [i, j] = q.dataset.at.split(',').map(Number);
          q.classList.toggle('in', i <= r && j <= c);
        }
      },
      put = (r, c) => {
        p.hidePopover();
        const l = cur().exprs.at(-1);
        if (l && l.latex === '' && !l.table) cur().exprs.pop();
        const x = insert({ latex: Matrix.blank(r, c) });
        /* the cursor starts in the first entry */
        setTimeout(() => {
          const t = $('tool').querySelector(`[data-id="${x.id}"] math-field`);
          if (t) (t.executeCommand('moveToMathfieldStart'), t.executeCommand('moveToNextPlaceholder'));
        }, 60);
      };
    f.onpointerover = (e) => {
      const q = e.target.closest('[data-at]')?.dataset.at.split(',');
      if (q) (([f.r.value, f.c.value] = q), mark(+q[0], +q[1]));
    };
    f.oninput = () => mark(+f.r.value, +f.c.value);
    f.onclick = (e) => {
      const q = e.target.closest('[data-at]')?.dataset.at.split(',').map(Number);
      if (q) put(...q);
    };
    f.onsubmit = (e) => {
      e.preventDefault();
      put(clamp(Math.round(+f.r.value) || 1, 1, N), clamp(Math.round(+f.c.value) || 1, 1, N));
    };
    p.showPopover();
    under(p, at);
    mark(2, 2);
    f.r.select();
  }

  /* ---- buttons around the graph ---- */
  $('xt').onclick = (e) => {
    const b = e.target.closest('button'),
      t = b?.dataset.t,
      m = on && cur();
    if (t === 'plus')
      menu(b, [
        [tr('Expression'), () => next()],
        [tr('Note'), () => insert({ note: '' })],
        [tr('Matrix…'), () => matrix(b)],
        [tr('Table'), () => insert({ latex: '', table: { h: ['x', 'y'], r: [] } })],
        [
          tr('Example…'),
          () =>
            menu(
              b,
              EX[dim(m)].map(([n, x]) => [
                n,
                () => {
                  const l = m.exprs.at(-1);
                  if (l && l.latex === '' && !l.table) m.exprs.pop();
                  m.exprs.push({ id: uid(), latex: x, color: shade(m) });
                  ready(m);
                  active = null;
                  App.note('');
                  list();
                  fit(m);
                  did();
                  $('tool').scrollTop = 1e6;
                },
              ]),
            ),
        ],
      ]);
    if (t === 'undo') back(-1);
    if (t === 'redo') back(1);
    if (t === 'edit') ((editing = !editing), list());
    if (t === 'shut') (open(false), $('xo').focus());
  };
  function open(yes) {
    wide = yes;
    Keep.set('xp', yes);
    $('gw').classList.toggle('shut', !yes);
    $('xo').hidden = yes;
  }
  $('xo').onclick = () => {
    open(true);
    $('xt').querySelector('[data-t=shut]').focus();
  };
  $('zi').onclick = () => scene.zoom(1.25);
  $('zo').onclick = () => scene.zoom(0.8);
  $('zr').onclick = () => {
    scene.reset();
    fit();
  };
  const settings = (yes) => {
    $('gs').hidden = !yes;
    $('wr').ariaExpanded = String(yes);
    if (yes) $('gs').innerHTML = axes(cur());
  };
  $('wr').onclick = () => settings($('gs').hidden);
  addEventListener('pointerdown', (e) => {
    if (!$('gs').hidden && !e.target.closest('#gs, #wr')) settings(false);
  });
  $('gs').onkeydown = (e) => {
    if (e.key === 'Escape') (settings(false), $('wr').focus());
  };
  const field = () => $('tool').querySelector('.x.on math-field') || [...$('tool').querySelectorAll('math-field')].at(-1);
  let pad = false;
  const keypad = (yes) => {
    pad = yes;
    Keypad.show(yes, dim(cur()), field);
    if (yes) {
      const f = field();
      f?.focus();
    }
  };
  $('kb').onclick = () => keypad(!pad);
  {
    const g = $('g2'),
      set = (w) => {
        w = Math.min(Math.max(w, 210), $('gw').offsetWidth * 0.6);
        $('gw').style.setProperty('--xp', w + 'px');
        Keep.set('xpw', w);
      },
      was = Keep.get('xpw');
    if (was) $('gw').style.setProperty('--xp', was + 'px');
    g.onpointerdown = (e) => {
      g.setPointerCapture(e.pointerId);
      const from = $('xp').offsetWidth - e.clientX;
      g.onpointermove = (m) => set(from + m.clientX);
      g.onpointerup = g.onpointercancel = () => (g.onpointermove = null);
    };
    g.ondblclick = () => ($('gw').style.removeProperty('--xp'), Keep.set('xpw', undefined));
    g.onkeydown = (e) => {
      const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
      if (d) (e.preventDefault(), set($('xp').offsetWidth + d));
    };
  }

  function chips() {
    $('ml').hidden = on.models.length < 2;
    $('ml').innerHTML = on.models
      .map(
        (m, i) =>
          `<div class="chip ${i === on.at ? 'on' : ''}"><button data-i="${i}" aria-pressed="${i === on.at}">${esc(m.name === 'Blank' ? tr('My graph') : m.name)}<small>${m.view === '3d' ? '3D' : '2D'}</small></button>${m.mine ? `<button class="cx" data-x="${i}" aria-label="${tr('Remove {name}', { name: esc(m.name) })}" title="${tr('Remove')}">${CROSS}</button>` : ''}</div>`,
      )
      .join('');
  }
  $('ml').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.i) return pick(+b.dataset.i);
    const i = +b.dataset.x,
      it = on,
      [gone] = on.models.splice(i, 1);
    pick(Math.max(0, on.at >= i ? on.at - 1 : on.at));
    touch();
    toast(tr('Removed {name}', { name: gone.name }), () => {
      it.models.splice(i, 0, gone);
      if (on === it) pick(i);
      touch();
    });
  };
  function pick(i) {
    stop();
    on.at = i;
    const m = cur();
    m.vars ??= {};
    m.seen ? sync(m) : ready(m);
    m.seen = true;
    chips();
    settings(false);
    keypad(false);
    $('hint').textContent = m.hint || '';
    active = scene.on = null;
    scene.set(m);
    past.has(m) || book(m);
    list();
  }
  function push(m) {
    const bare = !m.range && m.exprs?.length;
    if (
      on.models.length === 1 &&
      on.models[0].name === 'Blank' &&
      !Rows.drawn(on.models[0]).exprs.length &&
      !on.models[0].exprs.some((x) => x.latex?.trim() || x.note)
    )
      on.models = [];
    on.models.push(m);
    pick(on.models.length - 1);
    if (bare) fit(m);
    touch();
  }

  /* a model from the assistant is data from outside, so every field is checked before it is drawn */
  function clean(m) {
    const KINDS = ['graph', 'tilings', 'squares', 'lattice', 'solid'];
    if (!m || typeof m !== 'object') throw Error('No model was given');
    const view = m.view === '3d' || m.special?.type === 'solid' ? '3d' : '2d',
      out = {
        name: String(m.name || 'Model').slice(0, 40),
        view,
        vars: {},
        exprs: [],
        axes: { ...usual(), deg: false },
        readout: (Array.isArray(m.readout) ? m.readout : []).slice(0, 6).map(String),
        mine: true,
      };
    for (const [k, x] of Object.entries(m.vars || {})) {
      if (!/^[A-Za-z]$/.test(k)) throw Error(`Variable names are single letters, not ${k}`);
      const a = +(x.min ?? 0),
        b = +(x.max ?? 10),
        s = +(x.step ?? 1),
        d = +(x.v ?? x.value ?? a);
      if (![a, b, s, d].every(isFinite) || b <= a || s <= 0) throw Error(`Bad range for ${k}`);
      out.vars[k] = { v: d, min: Math.min(a, d), max: Math.max(b, d), step: s, ...(x.label && { label: String(x.label).slice(0, 30) }) };
    }
    const env = Object.fromEntries(Object.entries(out.vars).map(([k, x]) => [k, x.v]));
    for (const x of (Array.isArray(m.expressions) ? m.expressions : []).slice(0, 12)) {
      const latex = String(x?.latex ?? x),
        k = Rows.of({ view, vars: out.vars, exprs: [{ latex }] })[0];
      if (k.bad && !/^\s*[A-Za-z]\s*(\\left)?\(|\w\s*(\\left)?\(/.test(latex)) throw Error(`${latex}: ${k.bad}`);
      if (k.type === 'slider') {
        out.vars[k.key] ??= { v: k.v, min: Math.min(-5, k.v), max: Math.max(5, k.v), step: 0.1 };
        continue;
      }
      out.exprs.push({ id: uid(), latex, color: out.exprs.length % PAL.length, ...(x?.bars && { opt: { as: 'bars' } }) });
    }
    if (m.special) {
      const l = copy(m.special);
      if (!KINDS.includes(l.type)) throw Error(`Unknown special picture ${l.type}. Use ${KINDS.join(', ')}`);
      if (l.edges) l.edges = l.edges.filter(Array.isArray).map((e) => [e[0] | 0, e[1] | 0]);
      if (l.pos) l.pos = l.pos.filter((p) => Array.isArray(p) && p.every(isFinite)).map((p) => [+p[0], +p[1]]);
      out.layers = [{ ...l, color: 0 }];
      out.exprs = [];
    }
    if (!out.exprs.length && !out.layers) throw Error('A model needs expressions or a special picture');
    if (m.range)
      for (const k of ['x', 'y', 'z'])
        if (Array.isArray(m.range[k]) && m.range[k].length === 2) {
          const r = m.range[k].map((x) => Formula.value(x, env));
          if (r.every(isFinite) && r[1] > r[0]) (out.range ??= {})[k] = m.range[k];
        }
    if (
      view === '2d' &&
      !out.range?.y &&
      out.exprs.every(
        (x) =>
          (() => {
            try {
              return Tex.read(x.latex, 2).type;
            } catch {
              return '';
            }
          })() !== 'points',
      )
    )
      out.axes.equal = !out.range?.x;
    return out;
  }
  /* a small picture for the lab menu */
  function thumb(c, item) {
    const s = new Scene(c, { still: true }),
      m = item.models[item.at] || item.models[0];
    s.set({ ...m, cam: undefined, moved: undefined });
    return s;
  }
  /* a model as a picture for a proof, always on white */
  function picture(m) {
    const box = document.createElement('div'),
      c = document.createElement('canvas');
    box.style.cssText = 'position:fixed;left:-3000px;top:0;width:760px;height:620px';
    c.style.cssText = 'width:760px;height:620px;color:#26111a;background:#fff;border:0 solid #6d5059;outline:0 solid #dfcfd3';
    box.append(c);
    document.body.append(box);
    try {
      const s = new Scene(c);
      s.sizer.disconnect();
      s.set(copy(m));
      s.now();
      const o = document.createElement('canvas'),
        g = o.getContext('2d');
      o.width = c.width;
      o.height = c.height;
      g.fillStyle = '#fff';
      g.fillRect(0, 0, o.width, o.height);
      g.drawImage(c, 0, 0);
      return o.toDataURL('image/png');
    } finally {
      box.remove();
    }
  }
  return {
    picture,
    scene,
    put,
    add,
    push,
    clean,
    blank,
    stop,
    fixed,
    next,
    all: () => on.models,
    cur: () => on && cur(),
    thumb,
    fit,
    refresh() {
      if (!on) return;
      ready(cur());
      list();
      chips();
      scene.draw();
      mark();
    },
    /* an empty graph starts with an empty row, ready to be typed in */
    start() {
      const m = cur();
      if (!fixed(m) && !m.exprs.length) insert({ latex: '' });
      else focus(m.exprs.at(-1)?.id);
    },
    show(item) {
      on = item;
      open(wide);
      on.origin ??= Object.fromEntries(
        on.models.map((m) => [m.name, Object.fromEntries(Object.entries(m.vars || {}).map(([k, x]) => [k, x.v]))]),
      );
      pick(on.at || 0);
    },
    hide() {
      if (on) flush();
      stop();
      on = null;
    },
    readout: () => (scene.now(), $('ro').dataset.t || ''),
  };
})();
