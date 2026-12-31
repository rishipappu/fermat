/* Matrices of any size in the rows of a graph: written out, named (A=…), added, multiplied, raised to a power, transposed,
   inverted, and their determinants. What is read here is worked out again whenever a slider moves. */
const Matrix = (() => {
  const LIT = '\\\\begin\\{(?:[bpvB]?matrix|smallmatrix|array)\\}(?:\\{[^}]*\\})?([\\s\\S]*?)\\\\end\\{[a-zA-Z]*\\}',
    BRACKET = '(?:\\\\left\\s*[([]|[([])?\\s*',
    CLOSE = '\\s*(?:\\\\right\\s*[)\\]]|[)\\]])?',
    ONE = new RegExp(
      `^(\\s*(?:[^=]*=)?\\s*${BRACKET})(\\\\begin\\{[a-zA-Z]+\\}(?:\\{[^}]*\\})?)([\\s\\S]*?)(\\\\end\\{[a-zA-Z]*\\}${CLOSE}\\s*)$`,
    ),
    MOST = 8;
  const written = (s) => new RegExp(LIT).test(s);
  const tokens = (s) => String(s).match(/\\(?:begin|end)\{[a-zA-Z]+\}|\\[A-Za-z]+|\\[^A-Za-z]|\S/g) || [];
  const SPACE = /^\\([,;:! ]|quad|qquad|displaystyle|left|right|limits)$/;
  const size = (m) => `${m.r} × ${m.c}`;

  /* the entries of a matrix that is written out, as LaTeX */
  function cells(body) {
    const rows = [[[]]];
    let deep = 0;
    for (const t of tokens(body)) {
      if (t === '{' || t.startsWith('\\begin')) deep++;
      if (t === '}' || t.startsWith('\\end')) deep--;
      if (!deep && t === '\\\\') rows.push([[]]);
      else if (!deep && t === '&') rows.at(-1).push([]);
      else if (t !== '\\hline') rows.at(-1).at(-1).push(t);
    }
    const out = rows.map((r) => r.map((c) => c.map((t) => (/^\\[A-Za-z]+$/.test(t) ? t + ' ' : t)).join('')));
    if (out.length > 1 && out.at(-1).length === 1 && !out.at(-1)[0]) out.pop();
    return out;
  }
  /* a row that is one matrix written out, with or without a name: what is around the entries, and the entries */
  function only(latex) {
    const m = ONE.exec(latex);
    if (!m || written(m[1]) || written(m[4]) || /\\(begin|end)\{/.test(m[3])) return null;
    const e = cells(m[3]);
    return { e, r: e.length, c: Math.max(...e.map((r) => r.length)), env: m[2], before: m[1], after: m[4] };
  }
  const write = (e, env = '\\begin{bmatrix}') => `${env}${e.map((r) => r.join('&')).join('\\\\')}\\end{${/\{([a-zA-Z]+)\}/.exec(env)[1]}}`;
  /* the same matrix with more or fewer rows and columns. New entries are 0 */
  function resize(latex, r, c) {
    const m = only(latex);
    if (!m) return latex;
    const e = Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => m.e[i]?.[j] ?? '0'));
    return m.before + write(e, m.env).replace(/\\end\{[a-zA-Z]+\}$/, '') + m.after;
  }
  const blank = (r, c) => write(Array.from({ length: r }, () => Array(c).fill('\\placeholder{}')));

  /* ---- numbers ---- */
  const each = (r, c, f) => Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => f(i, j)));
  const times = (a, b) => each(a.length, b[0].length, (i, j) => a[i].reduce((s, x, k) => s + x * b[k][j], 0));
  const same = (n) => each(n, n, (i, j) => +(i === j));
  /* rows are swapped so that each step divides by the largest number there is */
  function reduce(a, more) {
    const n = a.length,
      A = a.map((r, i) => [...r, ...(more ? more[i] : [])]),
      top = Math.max(...a.flat().map(Math.abs), 0) || 1;
    let det = 1;
    for (let k = 0; k < n; k++) {
      let p = k;
      for (let i = k + 1; i < n; i++) if (Math.abs(A[i][k]) > Math.abs(A[p][k])) p = i;
      if (!(Math.abs(A[p][k]) > 1e-12 * top)) return { det: A.flat().every(isFinite) ? 0 : NaN, rest: null };
      if (p !== k) (([A[p], A[k]] = [A[k], A[p]]), (det = -det));
      const d = A[k][k];
      det *= d;
      for (let i = 0; i < n; i++) {
        if (i === k || (!more && i < k)) continue;
        const q = A[i][k] / d;
        if (q) for (let j = k; j < A[i].length; j++) A[i][j] -= q * A[k][j];
      }
      if (more) A[k] = A[k].map((x) => x / d);
    }
    return { det, rest: more && A.map((r) => r.slice(n)) };
  }
  const inverse = (a) => reduce(a, same(a.length)).rest || a.map((r) => r.map(() => NaN));
  function power(a, n) {
    let out = same(a.length);
    for (let b = a; n; n >>= 1, b = times(b, b)) if (n & 1) out = times(out, b);
    return out;
  }

  /* ---- reading. A part is { r, c, at } for a matrix, or { at } for a number, where at(env) works it out ---- */
  const isMatrix = (p) => p.r !== undefined;
  /* find: a letter -> the matrix or number that another row gave it, or nothing */
  function read(latex, find, deg) {
    const need = new Set();
    const number = (s) => {
      const f = Formula.parse(Tex.plain(s, deg));
      f.free.forEach((c) => need.add(c));
      return { at: f.run };
    };
    const named = (t, all, i) => /^[A-Za-z]$/.test(t || '') && all[i - 1] !== '_' && all[i + 1] !== '_' && find(t);
    const holds = (T) => T.some((t, i) => t.startsWith('\\begin') || named(t, T, i));
    /* where the bracket that opens at i closes */
    function close(T, i) {
      const o = T[i],
        begin = o.startsWith('\\begin'),
        c = begin ? null : { '(': ')', '[': ']', '{': '}' }[o];
      let deep = 0;
      for (let j = i; j < T.length; j++) {
        if (begin ? T[j].startsWith('\\begin') : T[j] === o) deep++;
        else if ((begin ? T[j].startsWith('\\end') : T[j] === c) && !--deep) return j;
      }
      throw Error(tr('A closing bracket is missing'));
    }
    const skip = (T, i) => (/^[([{]$/.test(T[i]) || T[i].startsWith('\\begin') ? close(T, i) : i);

    function sum(T) {
      const terms = [];
      let sign = 1,
        now = [];
      const end = () => {
        if (!now.length) throw Error(tr('Something is missing beside + or −'));
        terms.push([sign, product(now)]);
        now = [];
      };
      for (let i = 0; i < T.length; i++) {
        const t = T[i],
          j = skip(T, i);
        if (j > i) (now.push(...T.slice(i, j + 1)), (i = j));
        else if ((t === '+' || t === '-') && !/^(\^|\/|\\cdot|\\times)$/.test(now.at(-1) || '')) {
          if (now.length) (end(), (sign = 1));
          if (t === '-') sign = -sign;
        } else now.push(t);
      }
      end();
      const [first] = terms,
        shape = first[1];
      for (const [, p] of terms)
        if (isMatrix(p) !== isMatrix(shape)) throw Error(tr('A matrix and a number can’t be added'));
        else if (isMatrix(p) && (p.r !== shape.r || p.c !== shape.c))
          throw Error(
            tr('Only matrices of the same size can be added, and these are {size} and {other}', { size: size(shape), other: size(p) }),
          );
      if (terms.length === 1 && first[0] === 1) return shape;
      if (!isMatrix(shape)) return { at: (e) => terms.reduce((s, [k, p]) => s + k * p.at(e), 0) };
      return {
        r: shape.r,
        c: shape.c,
        at: (e) => {
          const l = terms.map(([k, p]) => [k, p.at(e)]);
          return each(shape.r, shape.c, (i, j) => l.reduce((s, [k, a]) => s + k * a[i][j], 0));
        },
      };
    }
    function join(a, b) {
      if (!a) return b;
      if (!isMatrix(a) && !isMatrix(b)) return { at: (e) => a.at(e) * b.at(e) };
      if (isMatrix(a) && isMatrix(b)) {
        if (a.c !== b.r)
          throw Error(
            tr('A {size} matrix can’t be multiplied by a {other} one, because {columns} columns don’t match {rows} rows', {
              size: size(a),
              other: size(b),
              columns: a.c,
              rows: b.r,
            }),
          );
        return { r: a.r, c: b.c, at: (e) => times(a.at(e), b.at(e)) };
      }
      const [m, k] = isMatrix(a) ? [a, b] : [b, a];
      return {
        r: m.r,
        c: m.c,
        at: (e) => {
          const q = k.at(e);
          return m.at(e).map((r) => r.map((x) => x * q));
        },
      };
    }
    const det = (p) => {
      if (!isMatrix(p)) throw Error(tr('Only a matrix has a determinant'));
      if (p.r !== p.c) throw Error(tr('Only a square matrix has a determinant, and this one is {size}', { size: size(p) }));
      return { at: (e) => reduce(p.at(e)).det };
    };
    /* what stands above a matrix, after ^ */
    function raise(p, up) {
      const s = up.join('').replace(/\\mathsf|\\mathrm|\\operatorname|[{}]/g, '');
      if (!isMatrix(p)) {
        const n = number(up.join(' '));
        return { at: (e) => p.at(e) ** n.at(e) };
      }
      if (/^(T|\\top|\\intercal)$/.test(s)) return { r: p.c, c: p.r, at: (e) => ((a) => each(p.c, p.r, (i, j) => a[j][i]))(p.at(e)) };
      if (!/^-?\d{1,3}$/.test(s))
        throw Error(tr('A matrix can be raised to a whole number, to −1 for its inverse, or to T for its transpose'));
      if (p.r !== p.c)
        throw Error(
          s[0] === '-'
            ? tr('Only a square matrix has an inverse, and this one is {size}', { size: size(p) })
            : tr('Only a square matrix has powers, and this one is {size}', { size: size(p) }),
        );
      const n = +s;
      return { r: p.r, c: p.c, at: (e) => power(n < 0 ? inverse(p.at(e)) : p.at(e), Math.abs(n)) };
    }
    function product(T) {
      let out = null,
        plain = []; // the part of the product that has only numbers in it
      const flush = () => {
        const s = plain.map((t) => (/^\\[A-Za-z]+$/.test(t) ? t + ' ' : t)).join('');
        plain = [];
        if (!s) return;
        if (/\/\s*$/.test(s)) throw Error('Nothing can be divided by a matrix. Multiply by its inverse, as in A^{-1}');
        out = join(out, number(s[0] === '/' ? '1' + s : s));
      };
      /* one matrix, or one number that comes from a matrix, with what is above it. Answers with where it ends, or -1 */
      function factor(i, put) {
        const t = T[i];
        let p, j;
        if (t === undefined) return -1;
        const word =
          /^\\det$/.test(t) || /^(d,e,t|t,r)$/.test(T.slice(i, i + (t === 'd' ? 3 : 2)).join())
            ? { end: t === '\\det' ? i : i + (t === 'd' ? 2 : 1), is: t === '\\det' || t === 'd' ? 'det' : 'tr' }
            : /^\\(operatorname|mathrm|text)$/.test(t) && T[i + 1] === '{'
              ? { end: close(T, i + 1), is: T.slice(i + 2, close(T, i + 1)).join('') }
              : null;
        if (t.startsWith('\\begin')) {
          j = close(T, i);
          let from = i + 1;
          if (/array/.test(t) && T[from] === '{') from = close(T, from) + 1;
          const e = cells(T.slice(from, j).join(' ')),
            c = Math.max(...e.map((r) => r.length));
          if (e.flat().some((x) => !x.trim()) || e.some((r) => r.length !== c)) throw Error(tr('Fill in the empty boxes'));
          const n = e.map((r) => r.map((x) => number(x).at));
          p = { r: e.length, c, at: (v) => n.map((r) => r.map((f) => f(v))) };
          if (/vmatrix/i.test(t)) p = det(p);
        } else if (/^[([{]$/.test(t)) {
          j = close(T, i);
          if (!holds(T.slice(i + 1, j))) return -1;
          p = sum(T.slice(i + 1, j));
        } else if (word && /^(det|tr)$/.test(word.is)) {
          let inner;
          j = factor(word.end + 1, (q) => (inner = q));
          if (j < 0) return -1;
          if (word.is === 'det') p = det(inner);
          else {
            if (!isMatrix(inner) || inner.r !== inner.c) throw Error(tr('Only a square matrix has a trace'));
            p = { at: (e) => inner.at(e).reduce((s, r, k) => s + r[k], 0) };
          }
          return (put(p), j);
        } else if (/^(\||\\[lr]?vert)$/.test(t)) {
          const bar = T.findIndex((x, k) => k > i && /^(\||\\[lr]?vert)$/.test(x));
          if (bar < 0 || !holds(T.slice(i + 1, bar))) return -1;
          p = det(sum(T.slice(i + 1, bar)));
          j = bar;
        } else if (/^\\(mathbf|boldsymbol|bm|mathrm)$/.test(t) && T[i + 1] === '{' && T[i + 3] === '}' && find(T[i + 2])) {
          p = find(T[i + 2]);
          j = i + 3;
        } else if (named(t, T, i)) {
          p = find(t);
          j = i;
        } else if (/^\\[dt]?frac$/.test(t) && T[i + 1] === '{') {
          const a = close(T, i + 1),
            b = T[a + 1] === '{' ? close(T, a + 1) : a + 1;
          if (!holds(T.slice(i, b + 1))) return -1;
          const under = T.slice(a + 1, b + 1);
          if (holds(under)) throw Error('Nothing can be divided by a matrix. Multiply by its inverse, as in A^{-1}');
          const n = number(under.join(' '));
          p = join(sum(T.slice(i + 2, a)), { at: (e) => 1 / n.at(e) });
          j = b;
        } else return -1;
        for (const m of p.need || []) need.add(m);
        while (T[j + 1] === '^') {
          const end = skip(T, j + 2);
          if (T[j + 2] === undefined) throw Error(tr('Something is missing after ^'));
          p = raise(p, T.slice(j + 2, end + 1));
          j = end;
        }
        return (put(p), j);
      }
      for (let i = 0; i < T.length; i++) {
        const t = T[i];
        if (/^\\(cdot|times|ast)$/.test(t) || t === '*') {
          flush();
          continue;
        }
        const before = plain;
        let got;
        const j = factor(i, (p) => (got = p));
        if (j >= 0) {
          plain = before;
          flush();
          out = join(out, got);
          i = j;
        } else {
          const end = skip(T, i);
          plain.push(...T.slice(i, end + 1));
          i = end;
        }
      }
      flush();
      if (!out) throw Error(tr('Something is missing'));
      return out;
    }

    const T = tokens(latex).filter((t) => !SPACE.test(t));
    if (T.some((t) => /^([=<>,]|\\(lt|gt|leq?|geq?))$/.test(t)))
      throw Error(tr('For a matrix, write one letter before the equals sign, as in A = …'));
    let p = sum(T);
    const bad = [...need].find((c) => 'xyzrθ'.includes(c));
    if (bad) throw Error(tr('A matrix can’t use {bad}. Only a single column can, as a vector field', { bad }));
    /* a row times a column is a number */
    if (p.r === 1 && p.c === 1) {
      const q = p;
      p = { at: (e) => q.at(e)[0][0] };
    }
    if (p.r > 40 || p.c > 40) throw Error(tr('This matrix is too large'));
    /* everything that is drawn from one matrix asks for the same numbers */
    const kept = new WeakMap(),
      at = p.at;
    return {
      ...p,
      need: [...need],
      at: (e) => {
        if (!kept.has(e)) kept.set(e, at(e));
        return kept.get(e);
      },
    };
  }
  const names = (s) => tokens(s).filter((t) => /^[A-Za-z]$/.test(t));
  /* a number as it is shown: whole when it is whole but for rounding */
  const round = (x) => (Math.abs(x - Math.round(x)) < 1e-9 ? Math.round(x) + 0 : +x.toPrecision(5));
  const tex = (a) => write(a.map((r) => r.map(round)));
  return { MOST, written, only, names, resize, blank, read, tex };
})();
