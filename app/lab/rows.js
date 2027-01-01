/* The rows of a graph: what each one is (an expression, a slider, a value, a table or a note), and definitions such as f(x)=x^2 or b=2a,
   which are written into the other rows before those are read. */
const Rows = (() => {
  const PAREN = '(?:\\\\left)?\\(',
    CLOSE = '(?:\\\\right)?\\)',
    HEAD = new RegExp(`^\\s*([A-Za-z])\\s*${PAREN}\\s*([a-z](?:\\s*,\\s*[a-z])*)\\s*${CLOSE}\\s*=([\\s\\S]+)$`),
    VAL = /^\s*([A-Za-z])\s*=([\s\S]+)$/,
    NUM = /^\s*-?\s*(\d+\.?\d*|\.\d+)\s*$/;
  const cut = (s) => String(s).match(/\\[A-Za-z]+|\\.|[^\\]/g) || [];
  /* replaces defined letters and functions in a piece of LaTeX */
  function write(s, defs, deep = 0) {
    if (deep > 6) throw Error(tr('This definition refers to itself'));
    const T = cut(s),
      out = [];
    for (let i = 0; i < T.length; i++) {
      if (/^\\(operatorname|text|mathrm|begin|end|mathbf)$/.test(T[i])) {
        do out.push(T[i]);
        while (T[i++] !== '}' && i < T.length);
        i--;
        continue;
      }
      const d = defs[T[i]],
        sub = T[i - 1] === '_' || T[i + 1] === '_' || (T[i - 1] === '{' && T[i - 2] === '_');
      if (!d || sub) {
        out.push(T[i]);
        continue;
      }
      if (!d.args) {
        out.push('\\left(', write(d.body, defs, deep + 1), '\\right)');
        continue;
      }
      let j = i + 1;
      while (T[j] === ' ') j++;
      if (T[j] === '\\left') j++;
      if (T[j] !== '(') {
        out.push(T[i]);
        continue;
      }
      const args = [''];
      let n = 1;
      for (j++; j < T.length; j++) {
        if (T[j] === '(') n++;
        if (T[j] === ')' && !--n) break;
        if (T[j] === ',' && n === 1) args.push('');
        else args[args.length - 1] += T[j] + (/^\\[A-Za-z]+$/.test(T[j]) ? ' ' : '');
      }
      args[args.length - 1] = args.at(-1).replace(/\\right\s*$/, '');
      if (args.length !== d.args.length)
        throw Error(tr.n('{name} takes {n} value', '{name} takes {n} values', d.args.length, { name: T[i] }));
      const mine = Object.fromEntries(d.args.map((a, k) => [a, '\\left(' + write(args[k], defs, deep + 1) + '\\right)']));
      /* the body is read with its own letters first */
      const body = cut(write(d.body, Object.fromEntries(Object.entries(defs).filter(([k]) => !d.args.includes(k))), deep + 1));
      out.push('\\left(', ...body.map((t, k) => (mine[t] && body[k - 1] !== '_' ? mine[t] : t)), '\\right)');
      i = j;
    }
    return out.map((t, k) => (/^\\[A-Za-z]+$/.test(t) && /^[A-Za-z]/.test(out[k + 1] || '') ? t + ' ' : t)).join('');
  }
  const points = (t) =>
    t.r
      .map((r) => r.map((c) => String(c ?? '').trim()))
      .filter((r) => r.every((c) => c !== ''))
      .map((r) => `(${r.join(',')})`)
      .join(',');
  const kept = new Map();
  function of(m) {
    const dim = m.view === '3d' ? 3 : 2,
      OWN = dim === 3 ? 'xyzrei' : 'xyrei',
      env = Object.fromEntries(Object.entries(m.vars || {}).map(([k, v]) => [k, v.v])),
      src = (m.exprs || []).map((x) => (x.note !== undefined ? '' : x.table ? points(x.table) : x.latex || '')),
      deg = !!m.axes?.deg,
      key =
        dim +
        (deg ? '°' : '') +
        (m.exprs || []).map((x) => (x.note !== undefined ? 'n' : x.table ? 't' : 'x')).join('') +
        src.join('\u0001') +
        Object.keys(env);
    let l = kept.get(key);
    if (!l) {
      const defs = {},
        twice = new Set();
      src.forEach((s) => {
        const h = HEAD.exec(s),
          v = !h && VAL.exec(s);
        const k = h ? h[1] : v && !OWN.includes(v[1]) && !NUM.test(v[2]) ? v[1] : '';
        if (!k) return;
        if (defs[k]) twice.add(k);
        else defs[k] = h ? { args: h[2].split(',').map((a) => a.trim()), body: h[3] } : { body: v[2] };
      });
      /* letters that stand for a matrix, or for something made from one. They are not written into the other rows */
      const mats = {};
      for (let more = true; more;) {
        more = false;
        for (const [k, d] of Object.entries(defs))
          if (!d.args && (Matrix.written(d.body) || Matrix.names(d.body).some((c) => c !== k && c in mats)))
            ((mats[k] = d), delete defs[k], (more = true));
      }
      const read = new Map(),
        find = (k) => {
          const d = Object.hasOwn(mats, k) && mats[k];
          if (!d) return null;
          if (!read.has(k)) {
            read.set(k, null);
            read.set(k, Matrix.read(write(d.body, defs), find, deg));
          }
          if (!read.get(k)) throw Error(tr('This definition refers to itself'));
          return read.get(k);
        };
      l = src.map((s, i) => {
        const x = m.exprs[i];
        if (x.note !== undefined) return { type: 'note' };
        if (!s.trim()) return { type: x.table ? 'table' : 'empty' };
        try {
          const h = HEAD.exec(s),
            v = !h && VAL.exec(s);
          if (!h && !x.table && (Matrix.written(s) || Matrix.names(s).some((c) => c in mats))) {
            const own = v && !OWN.includes(v[1]);
            if (own && twice.has(v[1])) throw Error(tr('{x} is defined more than once', { x: v[1] }));
            const one = Matrix.only(s);
            /* one column or one row with as many numbers as there are axes is a vector, or a field or a curve */
            if (
              one &&
              !/vmatrix/i.test(one.env) &&
              ((one.r === dim && one.c === 1) || (one.r === 1 && one.c === dim)) &&
              !/\\placeholder/.test(s)
            ) {
              const full = write(s, Object.fromEntries(Object.entries(defs).filter(([k]) => k !== v?.[1]))),
                r = Tex.read(full, dim, deg);
              return { type: 'expr', r, need: r.vars, full, one };
            }
            const M = Matrix.read(write(own ? v[2] : s, defs), find, deg);
            if (M.r === undefined) return { type: 'value', f: M.at, need: M.need };
            /* its columns are drawn when they are places on the graph */
            const rs =
              M.r === dim && M.c <= 12
                ? Array.from({ length: M.c }, (_, c) => ({
                    type: 'vector',
                    comps: Array.from({ length: dim }, (_, r) => (e) => M.at(e)[r][c]),
                    name: own ? v[1] + (M.c > 1 ? [...String(c + 1)].map((q) => '₀₁₂₃₄₅₆₇₈₉'[q]).join('') : '') : '',
                    kind: tr('Vector'),
                    vars: M.need,
                  }))
                : [];
            return { type: 'matrix', M, one, need: M.need, rs };
          }
          const num = /^[^=<>]+=([\s\S]+)$/.exec(s);
          if (num && NUM.test(num[1])) {
            const a = Tex.read(s, dim, deg);
            if (a.type === 'assign') return { type: 'slider', key: a.key, v: +num[1].replace(/\s/g, '') };
          }
          if (v && !OWN.includes(v[1])) {
            if (twice.has(v[1])) throw Error(tr('{x} is defined more than once', { x: v[1] }));
            const f = Tex.plain(write(v[2], defs), deg);
            return { type: 'value', f, need: Formula.parse(f).free };
          }
          if (h && twice.has(h[1])) throw Error(tr('{x} is defined more than once', { x: h[1] }));
          const full = h
              ? s.slice(0, s.length - h[3].length) +
                write(h[3], Object.fromEntries(Object.entries(defs).filter(([k]) => !h[2].includes(k))))
              : write(s, defs),
            r = Tex.read(full, dim, deg);
          if (r.type === 'assign') return { type: 'value', f: r.expr, need: [] };
          if (
            !/[=<>,]|\\[lg](e|t|eq)(?![a-z])/.test(s) &&
            r.type === (dim === 3 ? 'surface' : 'curve') &&
            !Formula.parse(r.expr).free.some((c) => 'xyrθ'.includes(c))
          )
            return { type: 'value', f: r.expr, need: r.vars };
          return { type: x.table ? 'table' : 'expr', r, need: r.vars, full };
        } catch (e) {
          return { type: 'expr', bad: e.message };
        }
      });
      if (kept.size > 60) kept.clear();
      kept.set(key, l);
    }
    return l.map((k) => (k.need?.length ? { ...k, miss: k.need.filter((c) => !(c in env)) } : k));
  }
  /* what a row draws. A matrix draws each of its columns */
  const parts = (k) => k.rs ?? (k.r ? [k.r] : []);
  const ready = (k) => parts(k).length > 0 && !k.miss?.length;
  return {
    of,
    ready,
    parts,
    value(k, m) {
      try {
        const v = Formula.value(k.f, Object.fromEntries(Object.entries(m.vars || {}).map(([q, x]) => [q, x.v])));
        return isFinite(v) ? v : null;
      } catch {
        return null;
      }
    },
    /* the model with only what can be drawn, for fitting the axes */
    drawn: (m) => {
      const l = of(m);
      return {
        ...m,
        exprs: (m.exprs || []).map((x, i) => ({ ...x, latex: l[i].full, rs: l[i].rs })).filter((x, i) => ready(l[i]) && !x.hide),
      };
    },
  };
})();
