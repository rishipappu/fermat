/* 2D and 3D models: the canvas in the work column, and expressions, controls and axis settings in the tools column. */
const Model = (() => {
  let on,
    gear = false;
  const api = { onchange: null };
  const cur = () => on.models[on.at] || on.models[0];
  const blank = (view) => ({ name: 'Blank', view, vars: {}, exprs: [], axes: { equal: view === '2d' }, readout: [] });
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
      $('cv').setAttribute('aria-label', `${m.name}. ${lines.join('. ') || (m.exprs || []).length + ' expressions'}`);
      /* the corners slider stops at the corners this solid has */
      const l = m.layers?.find((x) => x.type === 'solid'),
        c = l && m.vars?.[l.cut],
        n = l && SOLIDS[scene.word(l.name)]?.length;
      if (c && n && c.max !== n) ((c.max = n), (c.v = Math.min(c.v, n)), scene.draw(), side());
    },
  });
  onLook.push(() => on && scene.draw());
  for (const f of ['16px KaTeX_Main', 'bold 16px KaTeX_Main', 'italic 16px KaTeX_Math'])
    document.fonts?.load(f).then(
      () => on && scene.draw(),
      () => {},
    );
  document.fonts?.ready.then(() => on && scene.draw());

  const EX = {
    2: [
      ['Equation', 'y=x^2-3'],
      ['Circle', 'x^2+y^2=9'],
      ['Sideways parabola', 'x=y^2-4'],
      ['With sliders', 'y=a\\sin(bx)'],
      ['Point', '(2,3)'],
      ['Several points', '(1,1),(2,4),(3,9)'],
      ['Polar rose', 'r=4\\cos(3\\theta)'],
      ['Spiral', 'r=\\frac{\\theta}{3}'],
      ['Vector, angle brackets', '\\langle3,2\\rangle'],
      ['Vector, matrix', '\\begin{bmatrix}-2\\\\4\\end{bmatrix}'],
      ['Vector, i and j', '3\\mathbf{i}-2\\mathbf{j}'],
      ['Vector field', '\\langle-y,x\\rangle'],
      ['Vector field, i and j', '\\sin(y)\\mathbf{i}+\\cos(x)\\mathbf{j}'],
      ['Parametric curve', '(3\\cos t,2\\sin(2t))'],
      ['Sequence', 'a_n=\\frac{n(n+1)}{2}'],
      ['Inequality', 'y<x^2'],
      ['Disk', 'x^2+y^2\\le9'],
      ['Strip', '-1<x\\le2'],
      ['Region, two conditions', 'y>x^2,y<4'],
      ['Limited to an interval', 'y=x^2\\{0\\le x\\le2\\}'],
    ],
    3: [
      ['Surface', 'z=x^2-y^2'],
      ['With sliders', 'z=a\\sin x\\cos y'],
      ['Sphere', 'x^2+y^2+z^2=9'],
      ['Plane', 'x+y+z=3'],
      ['Spherical', '\\rho=2+\\sin(3\\varphi)'],
      ['Cone, spherical', '\\varphi=\\frac{\\pi}{6}'],
      ['Cylindrical', 'r=1+\\frac{z^2}{4}'],
      ['Point', '(1,2,3)'],
      ['Vector, angle brackets', '\\langle2,-3,4\\rangle'],
      ['Vector, matrix', '\\begin{bmatrix}3\\\\1\\\\2\\end{bmatrix}'],
      ['Vector, i, j and k', '2\\mathbf{i}+3\\mathbf{j}-\\mathbf{k}'],
      ['Vector field', '\\langle-y,x,1\\rangle'],
      ['Space curve', '(3\\cos t,3\\sin t,\\frac{t}{2})'],
      ['Torus', '((3+\\cos v)\\cos u,(3+\\cos v)\\sin u,\\sin v)'],
      ['Ball', 'x^2+y^2+z^2\\le9'],
      ['Region, two conditions', 'z>x^2+y^2,z<4'],
      ['Half space', 'x+y+z<2'],
      ['Limited surface', 'z=x^2-y^2\\{x^2+y^2<9\\}'],
    ],
  };
  /* sliders follow the letters that are in use */
  function sync(m) {
    if (fixed(m)) return;
    const used = new Set();
    const need = (s) => {
      try {
        Formula.parse(String(s)).free.forEach((c) => used.add(c));
      } catch {}
    };
    for (const x of m.exprs || []) {
      try {
        Tex.read(x.latex, dim(m)).vars.forEach((c) => used.add(c));
      } catch {}
      for (const r of Object.values(x.dom || {})) r.forEach(need);
      if (x.opt) for (const k of ['from', 'to']) if (typeof x.opt[k] === 'string') need(x.opt[k]);
    }
    for (const r of Object.values(m.range || {})) r.forEach(need);
    for (const r of m.readout || []) for (const f of r.matchAll(/\{([^{}]+)\}/g)) need(f[1]);
    for (const l of m.layers || []) for (const k of ['expr', 'x', 'y', 'z']) l[k] && need(l[k]);
    for (const c of used)
      m.vars[c] ??= { ...(/^[nmkN]$/.test(c) ? { v: 3, min: 0, max: 12, step: 1 } : { v: 1, min: -5, max: 5, step: 0.1 }), auto: true };
    for (const c of Object.keys(m.vars)) if (!used.has(c) && m.vars[c].auto) delete m.vars[c];
  }
  /* the axes follow the expressions until the reader sets them by hand */
  const follows = (m) => !fixed(m) && m.axes?.auto !== false && (m.exprs || []).some((x) => !x.hide);
  function fit(m = cur()) {
    if (!follows(m)) return;
    const c = $('cv'),
      r = Fit(m, (c.clientHeight - 44) / Math.max(1, c.clientWidth - 60) || 0.6),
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
    if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) return scene.draw();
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
    const r = Tex.read(latex, dim(m));
    if (r.type === 'assign') {
      const val = Formula.value(r.expr, {});
      m.vars[r.key] ??= { v: val, min: Math.min(-5, val), max: Math.max(5, val), step: 0.1 };
      put(r.key, val);
      return r;
    }
    const taken = m.exprs.map((x) => x.color),
      color = PAL.findIndex((_, i) => !taken.includes(i));
    m.exprs.push({ id: uid(), latex, color: color < 0 ? m.exprs.length % PAL.length : color });
    sync(m);
    return r;
  }
  $('ff').onsubmit = (e) => {
    e.preventDefault();
    const f = $('fx'),
      s = (f.value || '').trim();
    try {
      const r = add(s);
      App.note('');
      $('fe').textContent = '';
      f.setValue ? f.setValue('') : (f.value = '');
      f.focus();
      if (r.type !== 'assign') fit();
      side();
      scene.draw();
      touch();
      if (r.type === 'assign') toast(`Set ${r.key} to ${show(model().vars[r.key].v)}.`);
    } catch (err) {
      $('fe').textContent = err.message + '.';
    }
  };
  const model = cur;
  let fitT;
  $('fx').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (e.preventDefault(), $('ff').requestSubmit());
  });
  $('fx').addEventListener('input', () => ($('fe').textContent = ''));
  $('eg').onchange = () => {
    const x = $('eg').value;
    $('eg').value = '';
    if (x) ($('fx').setValue ? $('fx').setValue(x) : ($('fx').value = x), $('fx').focus());
    $('fe').textContent = '';
  };
  $('zi').onclick = () => scene.zoom(1.25);
  $('zo').onclick = () => scene.zoom(0.8);
  $('zr').onclick = () => {
    scene.reset();
    fit();
  };

  /* playing a variable back and forth */
  const playing = new Map(),
    stop = () => {
      playing.forEach(clearInterval);
      playing.clear();
    };
  function put(k, val) {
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
    }
    const r = $('r-' + k),
      n = $('n-' + k);
    if (r) ((r.min = x.min), (r.max = x.max), (r.value = x.v));
    if (n && document.activeElement !== n) n.value = x.v;
    scene.touch();
    scene.draw();
    touch();
    return true;
  }
  const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z"/></svg>',
    STOP = '<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>';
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

  /* ---- the tools column ---- */
  const num = (x) => (typeof x === 'number' ? +x.toPrecision(4) : x);
  function axes(m) {
    const a = (m.axes ??= {}),
      three = m.view === '3d',
      w = scene.win || {},
      types = new Set(
        (m.exprs || []).map((x) => {
          try {
            return Tex.read(x.latex, dim(m)).type;
          } catch {
            return '';
          }
        }),
      );
    const range = (k) =>
      w[k]
        ? `<div class="f"><span>${letter(k)} axis</span><span><input type="number" step="any" data-r="${k}0" aria-label="${k} from" value="${num(w[k][0])}"> to <input type="number" step="any" data-r="${k}1" aria-label="${k} to" value="${num(w[k][1])}"></span></div>`
        : '';
    const tick = (k) =>
      `<div class="f"><label for="t${k}">${letter(k)} tick every</label><input type="number" min="0" step="any" id="t${k}" data-a="t${k}" value="${a['t' + k] || ''}" placeholder="Auto"></div>`;
    const check = (k, t, d = true) =>
      `<label class="ck"><input type="checkbox" data-a="${k}" ${(a[k] ?? d) ? 'checked' : ''}> ${t}</label>`;
    return `<div id="ax">${['x', 'y', ...(three ? ['z'] : [])].map(range).join('')}${['x', 'y', ...(three ? ['z'] : [])].map(tick).join('')}
      <div class="f"><label for="azm">Zoom</label><input type="range" id="azm" min="-1.2" max="2.4" step="0.05" value="${Math.log(scene.view.zoom)}"></div>
      ${fixed(m) ? '' : check('auto', 'Fit the axes to the expressions')}${check('grid', 'Grid')}${check('nums', 'Numbers on the axes')}${three ? check('mesh', 'Lines on surfaces') : check('ticks', 'Tick marks') + check('equal', 'Same scale on both axes', false) + check('polar', 'Polar grid', types.size > 0 && [...types].every((t) => t === 'polar'))}
      ${types.has('dots') || types.has('vector') ? check('labels', 'Labels on points and vectors') : ''}
      ${types.has('field') ? `<div class="f"><label for="ad">Arrows</label><input type="range" id="ad" data-a="density" min="8" max="${three ? 26 : 36}" value="${a.density || 16}"></div>` : ''}
      ${three && ['surface', 'param', 'implicit3'].some((t) => types.has(t)) ? `<div class="f"><label for="ao">Opacity</label><input type="range" id="ao" data-a="opacity" min="0.2" max="1" step="0.05" value="${a.opacity || 1}"></div>` : ''}
      <button class="gh" data-do="axreset">Reset axes</button></div>`;
  }
  function about(x, m) {
    try {
      const r = Tex.read(x.latex, dim(m));
      return { r, t: r.kind };
    } catch (e) {
      return { bad: e.message };
    }
  }
  function side() {
    const m = cur(),
      el = $('tool'),
      vars = Object.entries(m.vars || {}),
      fx = fixed(m);
    const head = `<h2>${fx ? esc(m.name) : 'Expressions'}${fx ? '' : `<button class="gh ax" data-do="gear" aria-expanded="${gear}" title="Axes and view"><svg viewBox="0 0 24 24"><path d="M6 3.500V18h14.500M3.500 6L6 3.500 8.500 6M18 15.500l2.500 2.500-2.500 2.500M10.500 16.500v3M14.500 16.500v3M4.500 13.500h3M4.500 9.500h3"/></svg>Axes</button>`}</h2>`;
    el.innerHTML =
      head +
      (gear && !fx ? axes(m) : '') +
      (fx
        ? ''
        : `<div id="xs">${
            (m.exprs || [])
              .map((x, i) => {
                const a = about(x, m),
                  dom = a.r?.dom && { ...a.r.dom, ...x.dom },
                  sq = a.r?.type === 'points' && { from: x.opt?.from ?? 0, to: x.opt?.to ?? 12 };
                return `<div class="x" data-id="${(x.id ??= uid())}"><button class="sw ${x.hide ? 'off' : ''}" style="--c:${PAL[x.color % PAL.length]}" data-do="hide" aria-pressed="${!x.hide}" aria-label="Show expression ${i + 1}" title="${x.hide ? 'Show' : 'Hide'}">${i + 1}</button><math-field aria-label="Expression ${i + 1}">${esc(x.latex)}</math-field><button class="ib" data-do="rm" aria-label="Remove expression ${i + 1}" title="Remove">${CROSS}</button><small class="${a.bad ? 'bad' : ''}">${esc(a.bad ? a.bad + '.' : a.t)}</small>${
                  dom
                    ? Object.entries(dom)
                        .map(
                          ([k, d]) =>
                            `<span class="dm">${letter(k)} from <input data-d="${k}0" aria-label="${k} from" value="${esc(nice(d[0]))}"> to <input data-d="${k}1" aria-label="${k} to" value="${esc(nice(d[1]))}"></span>`,
                        )
                        .join('')
                    : ''
                }${sq ? `<span class="dm">${letter(a.r.var)} from <input data-q="from" aria-label="from" value="${sq.from}"> to <input data-q="to" aria-label="to" value="${sq.to}"></span>` : ''}</div>`;
              })
              .join('') || '<p>Nothing here yet. Add an expression above the graph.</p>'
          }</div>`) +
      (vars.length
        ? `<h3>Controls<button class="lk" data-do="rv">Reset</button></h3>` +
          vars
            .map(([k, x]) =>
              x.options
                ? `<div class="var"><label for="s-${k}">${esc(x.label || k)}</label><select id="s-${k}" data-k="${k}">${x.options.map((o) => `<option ${o === x.v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`
                : `<div class="var"><label for="n-${k}"><i>${letter(k)}</i>${esc(x.label || '')}</label><input type="number" id="n-${k}" aria-label="${esc(x.label || k)}" data-k="${k}" value="${x.v}" step="${x.step}"><button data-play="${k}" class="ib" aria-label="Play ${k}" title="Play">${playing.has(k) ? STOP : PLAY}</button><input type="range" id="r-${k}" data-k="${k}" aria-label="${esc(x.label || k)}" min="${x.min}" max="${x.max}" step="${x.step}" value="${x.v}"></div>`,
            )
            .join('')
        : '');
    el.querySelectorAll('math-field').forEach(quiet);
  }
  const nice = (d) => String(d).replace(/\bpi\b/g, 'π');
  const quiet = (f) => {
    if ('menuItems' in f)
      try {
        f.menuItems = [];
        f.mathVirtualKeyboardPolicy = 'manual';
      } catch {}
  };
  const row = (e) => {
    const d = e.target.closest('.x');
    return d && cur().exprs.find((x) => x.id === d.dataset.id);
  };
  /* called for anything typed or clicked in the tools column while a model is open */
  function input(e) {
    const m = cur(),
      t = e.target,
      x = row(e),
      a = (m.axes ??= {});
    if (t.dataset.k) return put(t.dataset.k, t.value);
    if (x && t.tagName === 'MATH-FIELD') {
      x.latex = t.value;
      const was = Object.keys(m.vars).join(),
        i = about(x, m),
        s = t.closest('.x').querySelector('small');
      s.textContent = i.bad ? i.bad + '.' : i.t;
      s.className = i.bad ? 'bad' : '';
      sync(m);
      clearTimeout(fitT);
      if (!i.bad) fitT = setTimeout(() => on && cur() === m && fit(m), 500);
      if (Object.keys(m.vars).join() !== was) t.closest('.x').dataset.stale = '1';
    } else if (x && t.dataset.d) {
      const k = t.dataset.d.slice(0, -1),
        n = +t.dataset.d.at(-1),
        d = about(x, m).r?.dom?.[k];
      try {
        Formula.parse(t.value);
      } catch {
        return;
      }
      ((x.dom ??= {})[k] ??= [...d])[n] = t.value;
      sync(m);
    } else if (x && t.dataset.q) {
      try {
        Formula.parse(t.value);
      } catch {
        return;
      }
      (x.opt ??= {})[t.dataset.q] = isFinite(+t.value) ? +t.value : t.value;
    } else if (t.id === 'azm') scene.view.zoom = Math.exp(+t.value);
    else if (t.dataset.a) a[t.dataset.a] = t.type === 'checkbox' ? t.checked : t.value === '' ? undefined : +t.value;
    else return;
    scene.touch();
    scene.draw();
    touch();
  }
  function change(e) {
    const m = cur(),
      t = e.target;
    if (t.dataset.r) {
      const k = t.dataset.r[0],
        w = scene.win,
        get = (q) => {
          const el = (i) => $('ax').querySelector(`[data-r="${q}${i}"]`);
          return [+el(0).value, +el(1).value];
        },
        r = get(k);
      if (!r.every(isFinite) || r[1] <= r[0]) return toast('The second number must be larger.');
      (m.axes ??= {}).auto = false;
      m.range = { ...(m.view === '3d' ? { x: w.x, y: w.y, z: w.z } : { x: w.x, ...(m.axes.equal ? {} : { y: w.y }) }), ...m.range, [k]: r };
      if (m.view !== '3d') {
        for (const q of ['x', 'y']) if (q !== k) m.range[q] = [...w[q]];
        if (k === 'y') m.axes.equal = false;
        else if (m.axes.equal) delete m.range.y;
        Object.assign(scene.view, { zoom: 1, px: 0, py: 0 });
      }
      scene.now();
      side();
      return touch();
    }
    if (t.dataset.a === 'equal') {
      m.axes.own = true;
      if (m.axes.auto !== false) (fit(m), side());
      else if (t.checked && m.range?.y) (delete m.range.y, scene.draw());
    }
    if (t.dataset.a === 'auto' && t.checked) (fit(m), side());
    if (t.type === 'number' && t.dataset.k) t.value = m.vars[t.dataset.k].v;
    if (t.tagName === 'MATH-FIELD' && t.closest('.x')?.dataset.stale)
      setTimeout(() => {
        if (!$('tool').contains(document.activeElement) || document.activeElement.tagName !== 'MATH-FIELD') side();
      });
  }
  function click(e) {
    const b = e.target.closest('button'),
      m = cur(),
      x = row(e);
    if (!b) return;
    if (b.dataset.play) return toggle(b.dataset.play, b);
    const d = b.dataset.do;
    if (d === 'gear') {
      gear = !gear;
      side();
      return $('tool').querySelector('[data-do=gear]').focus();
    }
    if (d === 'axreset') {
      m.axes = { equal: m.view === '2d' };
      delete m.range;
      scene.reset();
      fit(m);
      scene.now();
      side();
      return touch();
    }
    if (d === 'rv') {
      const from = on.origin?.[m.name];
      stop();
      for (const [k, q] of Object.entries(m.vars)) q.v = from?.[k] ?? (q.options ? q.options[0] : Math.min(q.max, Math.max(q.min, 1)));
      side();
      scene.draw();
      return touch();
    }
    if (d === 'hide') {
      x.hide = !x.hide;
      side();
      scene.draw();
      return touch();
    }
    if (d === 'rm') {
      const i = m.exprs.indexOf(x),
        vars = copy(m.vars);
      m.exprs.splice(i, 1);
      sync(m);
      fit(m);
      side();
      scene.draw();
      touch();
      toast('Removed the expression', () => {
        m.exprs.splice(i, 0, x);
        m.vars = { ...vars, ...m.vars };
        if (on && cur() === m) (side(), scene.draw());
        touch();
      });
    }
  }
  $('tool').addEventListener('focusin', (e) => {
    const x = on && $('m-model').offsetParent && row(e);
    if ((x?.id || null) !== scene.on) ((scene.on = x?.id || null), on && scene.draw());
  });
  $('tool').addEventListener('focusout', (e) => {
    if (!$('tool').contains(e.relatedTarget)) scene.on = null;
  });

  function chips() {
    $('ml').hidden = on.models.length < 2 && !fixed(cur());
    $('ml').innerHTML =
      on.models
        .map(
          (m, i) =>
            `<div class="chip ${i === on.at ? 'on' : ''}"><button data-i="${i}" aria-pressed="${i === on.at}">${esc(m.name)}<small>${m.view === '3d' ? '3D' : '2D'}</small></button>${m.mine ? `<button class="cx" data-x="${i}" aria-label="Remove ${esc(m.name)}" title="Remove">${CROSS}</button>` : ''}</div>`,
        )
        .join('') + `<div class="chip"><button data-new title="Start an empty model">Blank</button></div>`;
  }
  $('ml').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('new' in b.dataset) return push({ ...blank(cur().view), mine: true });
    if (b.dataset.i) return pick(+b.dataset.i);
    const i = +b.dataset.x,
      it = on,
      [gone] = on.models.splice(i, 1);
    pick(Math.max(0, on.at >= i ? on.at - 1 : on.at));
    touch();
    toast(`Removed ${gone.name}`, () => {
      it.models.splice(i, 0, gone);
      if (on === it) pick(i);
      touch();
    });
  };
  function pick(i) {
    stop();
    on.at = i;
    const m = cur(),
      fx = fixed(m);
    m.vars ??= {};
    sync(m);
    chips();
    $('ff').hidden = fx;
    $('eg').innerHTML =
      `<option value="">Examples</option>${EX[dim(m)].map(([n, x]) => `<option value="${esc(x)}">${esc(n)}</option>`).join('')}`;
    $('fx').placeholder = m.view === '3d' ? '\\text{Type math, such as } z=x^2-y^2' : '\\text{Type math, such as } y=x^2';
    $('hint').textContent = m.hint || (m.view === '3d' ? 'Drag to turn, scroll to zoom' : 'Drag to move, scroll to zoom');
    scene.on = null;
    scene.set(m);
    side();
  }
  function push(m) {
    const bare = !m.range && m.exprs?.length;
    if (on.models.length === 1 && on.models[0].name === 'Blank' && !on.models[0].exprs.length && !on.models[0].mine) on.models = [];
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
        axes: {},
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
        r = Tex.read(latex, view === '3d' ? 3 : 2);
      if (r.type === 'assign') continue;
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
    if (view === '2d' && !out.range?.y && out.exprs.every((x) => Tex.read(x.latex, 2).type !== 'points')) out.axes.equal = !out.range?.x;
    return out;
  }
  $('ff').hidden = false;
  setTimeout(() => quiet($('fx')));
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
  return Object.assign(api, {
    picture,
    scene,
    side,
    input,
    change,
    click,
    put,
    add,
    push,
    clean,
    blank,
    stop,
    fixed,
    all: () => on.models,
    cur: () => on && cur(),
    thumb,
    fit,
    refresh() {
      side();
      chips();
      scene.draw();
    },
    show(item) {
      on = item;
      on.origin ??= Object.fromEntries(
        on.models.map((m) => [m.name, Object.fromEntries(Object.entries(m.vars || {}).map(([k, x]) => [k, x.v]))]),
      );
      pick(on.at || 0);
    },
    hide() {
      stop();
      on = null;
    },
    readout: () => (scene.now(), $('ro').dataset.t || ''),
  });
})();
