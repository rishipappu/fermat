/* A .flab can come from anyone, so everything in it is checked before it becomes a lab. src/flab.js reads and writes the files. */
const Flab = (() => {
  /* text that people write, which is escaped wherever it is shown. Every other text may only have harmless characters in it */
  const WORDS = new Set(
    'title desc name names text latex note label say proof quote prob hint err did sug t s book section of readout options mine r caption'.split(
      ' ',
    ),
  );
  const KEY = /^[\p{L}\d_ .:|-]{1,60}$/u,
    PLAIN = /^[^<>"'`&;]{0,300}$/,
    BANNED = new Set(['__proto__', 'constructor', 'prototype']);
  const ID = /^[\w-]{1,40}$/,
    id = (x) => (typeof x === 'string' && ID.test(x) ? x : uid());
  const num = (x, d = 0) => (typeof x === 'number' && isFinite(x) && Math.abs(x) < 1e7 ? x : d);
  const str = (x, n = 300) => (typeof x === 'string' ? x.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n) : '');
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}),
    arr = (x, n = 5000) => (Array.isArray(x) ? x.slice(0, n) : []);
  function safe(x, words = false, deep = 0) {
    if (typeof x === 'boolean' || x === null) return x;
    if (typeof x === 'number') return isFinite(x) ? x : 0;
    if (typeof x === 'string') return words ? str(x, 400000) : PLAIN.test(x) ? x : undefined;
    if (typeof x !== 'object' || deep > 12) return undefined;
    if (Array.isArray(x))
      return x
        .slice(0, 20000)
        .map((y) => safe(y, words, deep + 1))
        .filter((y) => y !== undefined);
    const o = {};
    for (const [k, y] of Object.entries(x).slice(0, 2000))
      if (KEY.test(k) && !BANNED.has(k)) {
        const z = safe(y, words || WORDS.has(k), deep + 1);
        if (z !== undefined) o[k] = z;
      }
    return o;
  }
  const point = (p) => [num(p?.[0]), num(p?.[1])];
  const line = (l) => ({
    k: ['p', 'h', 'ck', 'ul', 'ol', 'al'].includes(l?.k) ? l.k : 'p',
    d: Math.min(4, Math.max(0, num(l?.d) | 0)),
    s: str(l?.s, 5000),
    ...(l?.x && { x: true }),
  });
  function board(b) {
    const v = obj(b?.v),
      els = [];
    for (const e of arr(b?.els)) {
      if (!['pen', 'line', 'arrow', 'rect', 'ell', 'dia', 'tri', 'axes', 'nline', 'eq', 'text'].includes(e?.t)) continue;
      const o = { id: id(e.id), t: e.t, c: Math.max(0, num(e.c) | 0) };
      if (e.t === 'pen')
        Object.assign(o, { p: arr(e.p, 20000).map(point), w: Math.min(2, Math.max(0, num(e.w) | 0)), ...(e.hl && { hl: true }) });
      else if (e.t === 'line' || e.t === 'arrow')
        Object.assign(o, {
          a: point(e.a),
          b: point(e.b),
          w: Math.min(2, Math.max(0, num(e.w) | 0)),
          ...(ID.test(e.from || '') && { from: e.from }),
          ...(ID.test(e.to || '') && { to: e.to }),
        });
      else {
        Object.assign(o, { x: num(e.x), y: num(e.y) });
        for (const k of ['w', 'h', 'z', 'w0']) if (typeof e[k] === 'number') o[k] = Math.min(20000, Math.max(0, num(e[k])));
        if (o.w0 !== undefined) o.w0 = Math.min(2, o.w0 | 0);
        if (/^(rect|ell|dia|tri|axes|nline)$/.test(e.t)) ((o.w ||= 120), (o.h ||= 80));
        if (e.f) o.f = true;
        if (e.t === 'eq') o.s = str(e.s, 5000);
        else if (e.l || e.t === 'text') ((o.l = arr(e.l, 500).map(line)), o.l.length || (o.l = [line({})]));
      }
      if (e.t !== 'pen' || o.p.length) els.push(o);
    }
    return { els, v: { x: num(v.x), y: num(v.y), z: Math.min(8, Math.max(0.05, num(v.z, 1) || 1)) } };
  }
  /* pairs such as { x: [0, 'a'] }, each a number or a short formula */
  const pairs = (r) =>
    Object.fromEntries(
      Object.entries(obj(r)).filter(
        ([, q]) => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === 'number' || typeof v === 'string'),
      ),
    );
  const slider = (x) =>
    Array.isArray(x.options)
      ? { ...x, options: x.options.map(String), v: String(x.v ?? '') }
      : { ...x, v: num(x.v, 1), min: num(x.min, -5), max: num(x.max, 5), step: num(x.step, 0.1) || 0.1 };
  function row(x) {
    const o = { ...x, id: id(x.id) };
    if (x.note !== undefined) return { ...o, note: str(x.note, 5000) };
    Object.assign(o, { latex: str(x.latex, 5000), color: Math.abs(num(x.color) | 0) });
    if (x.table) {
      const h = arr(x.table.h, 20).map((c) => str(c, 40));
      if (h.length) o.table = { h, r: arr(x.table.r, 500).map((r) => h.map((_, i) => String(arr(r)[i] ?? '').slice(0, 200))) };
      else delete o.table;
    }
    if (x.dom) o.dom = pairs(x.dom);
    if (x.opt) o.opt = obj(x.opt);
    return o;
  }
  function model(m) {
    const o = {
      ...m,
      name: str(m.name, 80) || 'Model',
      view: m.view === '3d' ? '3d' : '2d',
      vars: Object.fromEntries(
        Object.entries(obj(m.vars))
          .filter(([, x]) => x && typeof x === 'object')
          .map(([k, x]) => [k, slider(x)]),
      ),
      axes: obj(m.axes),
      readout: arr(m.readout, 12).filter((r) => typeof r === 'string'),
      exprs: arr(m.exprs, 200)
        .filter((x) => x && typeof x === 'object')
        .map(row),
    };
    if (m.layers) o.layers = arr(m.layers, 6).filter((x) => ['graph', 'tilings', 'squares', 'lattice', 'solid'].includes(x?.type));
    if (m.range) o.range = pairs(m.range);
    if (m.cam) o.cam = Object.fromEntries(Object.entries(obj(m.cam)).filter(([, v]) => typeof v === 'number'));
    if ('hint' in m) o.hint = str(m.hint, 500);
    return o;
  }
  function item(i) {
    const o = safe(i);
    o.id = id(i.id);
    if (!Object.hasOwn(App.TOOLS, o.tool)) o.tool = 'new';
    if (i.board) o.board = board(i.board);
    else delete o.board;
    for (const k of ['proof', 'name', 'prob', 'say', 'from']) if (k in o && typeof o[k] !== 'string') delete o[k];
    for (const k of ['sug', 'plan']) if (k in o && !Array.isArray(o[k])) delete o[k];
    if (o.p && typeof o.p.n !== 'string') delete o.p;
    if ('models' in o) {
      o.models = arr(o.models, 60)
        .filter((m) => m && typeof m === 'object')
        .map(model);
      o.at = Math.min(Math.max(0, num(o.at) | 0), Math.max(0, o.models.length - 1));
    }
    if (
      o.check &&
      !(
        Array.isArray(o.check.steps) &&
        o.check.steps.every((s) => ['ok', 'gap', 'wrong'].includes(s?.verdict) && typeof s.note === 'string' && typeof s.quote === 'string')
      )
    )
      delete o.check;
    if (o.cases) {
      const c = o.cases,
        a = num(c.from) | 0;
      o.cases = {
        from: a,
        to: Math.min(a + 40, Math.max(a, num(c.to, a + 8) | 0)),
        cols: arr(c.cols, 20).map((x) => ({ id: id(x?.id), latex: str(x?.latex, 2000) })),
        mine: obj(c.mine),
        vars: Object.fromEntries(Object.entries(obj(c.vars)).map(([k, x]) => [k, num(x)])),
      };
    }
    if (o.tool === 'proof') o.proof ??= '';
    if (o.start && !/^(2d|3d|concept)$/.test(o.tool)) delete o.start;
    if (/^(2d|3d|concept)$/.test(o.tool) && !o.models?.length) o.models = [Model.blank(o.tool === '3d' ? '3d' : '2d')];
    if (o.tool === 'plan') o.board ??= board({});
    return o;
  }
  const where = (p) =>
    p && typeof p === 'object'
      ? {
          book: str(p.book, 200),
          id: str(p.id, 300),
          page: Math.max(1, num(p.page, 1) | 0),
          label: str(String(p.label ?? ''), 20),
          note: str(p.note, 60),
          section: str(p.section, 200),
        }
      : undefined;
  function check(l) {
    const d = l.doc && typeof l.doc === 'object' ? l.doc : null,
      when = (t) => (num(t / 1e6) ? Math.round(t) : Date.now());
    const doc = d && {
      kind: d.kind === 'pdf' ? 'pdf' : 'text',
      name: str(d.name, 200) || 'Document',
      ...(d.kind === 'pdf' ? { file: id(d.file) } : { text: str(d.text, 400000) }),
      hl: arr(d.hl)
        .filter((h) => h && Array.isArray(h.at) && h.at.every((q) => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite)))
        .map((h) => safe(h)),
      ...(d.sample && { sample: true }),
      ...(Array.isArray(d.names) && { names: d.names.slice(0, 500).map((x) => str(x, 70)) }),
      ...(typeof d.thumb === 'string' &&
        /^data:image\/jpeg;base64,[\w+/=]+$/.test(d.thumb) &&
        d.thumb.length < 400000 && { thumb: d.thumb }),
      ...(d.from && { from: where(d.from) }),
    };
    const items = arr(l.items, 200)
      .filter((i) => i && typeof i === 'object')
      .map(item);
    return {
      id: id(l.id),
      title: str(l.title, 80),
      desc: str(l.desc, 300),
      created: when(l.created),
      updated: when(l.updated),
      savedAt: when(l.savedAt),
      doc,
      sel: l.sel && typeof l.sel.n === 'string' ? { n: str(l.sel.n, 12), part: /^[a-z]$/.test(l.sel.part || '') ? l.sel.part : '' } : null,
      items,
      cur: Math.min(Math.max(items.length ? 0 : -1, num(l.cur) | 0), items.length - 1),
      chat: arr(l.chat, 2000)
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .map((m) => ({
          role: m.role,
          text: str(m.text, 100000),
          ...(m.quote && { quote: str(m.quote, 5000) }),
          ...(m.err && { err: str(m.err, 500) }),
          ...(Array.isArray(m.did) && { did: m.did.slice(0, 20).map((x) => str(x, 200)) }),
        })),
      ...(l.place && { place: where(l.place) }),
      ...(l.aside?.length && {
        aside: arr(l.aside, 200)
          .map((x) => safe(x))
          .filter((x) => x && typeof x === 'object'),
      }),
      ...(l.view && {
        view: {
          zoom: Math.min(4, Math.max(0.3, num(l.view.zoom, 1))),
          size: Math.min(40, Math.max(10, num(l.view.size, 16))),
          font: l.view.font === 'sans' ? 'sans' : 'serif',
          gap: Math.min(3, Math.max(1, num(l.view.gap, 1.5))),
        },
      }),
    };
  }

  return {
    where,
    check,
    /* the same lab under new names, so that two copies never share a file */
    renamed({ lab, files }) {
      let s = JSON.stringify({ ...lab, id: uid() });
      const out = {};
      for (const [key, f] of Object.entries(files)) {
        const [kind, was] = key.split(':'),
          now = uid();
        s =
          kind === 'doc'
            ? s.replaceAll(`"file":"${was}"`, `"file":"${now}"`)
            : s.replaceAll(`(img:${was}`, `(img:${now}`).replaceAll(`{fig-${was}}`, `{fig-${now}}`);
        out[`${kind}:${now}`] = f;
      }
      return { lab: JSON.parse(s), files: out };
    },
  };
})();
