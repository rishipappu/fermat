/* Turns typeset math (LaTeX from the expression box, or from the assistant) into something the Lab can draw. */
const Tex = (() => {
  const SKIP = new Set([
    '\\left',
    '\\right',
    '\\,',
    '\\;',
    '\\:',
    '\\!',
    '\\ ',
    '\\quad',
    '\\qquad',
    '\\displaystyle',
    '\\limits',
    '\\bigl',
    '\\bigr',
    '\\Bigl',
    '\\Bigr',
    '\\big',
    '\\Big',
    '~',
  ]);
  const FUN = Object.fromEntries('sin cos tan sinh cosh tanh exp ln log min max gcd'.split(' ').map((n) => ['\\' + n, n]));
  Object.assign(FUN, { '\\arcsin': 'asin', '\\arccos': 'acos', '\\arctan': 'atan' });
  const RECIP = { '\\sec': 'cos', '\\csc': 'sin', '\\cot': 'tan' };
  const GREEK = {
    alpha: 'α',
    beta: 'β',
    gamma: 'γ',
    delta: 'δ',
    theta: 'θ',
    vartheta: 'θ',
    lambda: 'λ',
    mu: 'μ',
    rho: 'ρ',
    varrho: 'ρ',
    sigma: 'σ',
    tau: 'τ',
    phi: 'φ',
    varphi: 'φ',
    psi: 'ψ',
    omega: 'ω',
    epsilon: 'ε',
    varepsilon: 'ε',
    eta: 'η',
    kappa: 'κ',
    xi: 'ξ',
  };
  const UNIT = { i: 'ı', j: 'ȷ', k: 'ĸ' };
  const WORDS = Formula.names.filter((n) => n.length > 1).sort((a, b) => b.length - a.length);

  /* true while an expression is read in which angles are degrees. The Scene always works in radians */
  let degrees = false;
  const RAD = () => (degrees ? '*(pi/180)' : '');
  const TURN = () => (degrees ? 360 : '2pi');
  /* θ and φ of the Scene, as the expression means them */
  const angles = (s, dim) => (degrees ? s.replace(dim === 3 ? /[θφ]/g : /θ/g, (c) => `(${c}*(180/pi))`) : s);

  function plain(latex) {
    const T = String(latex).match(/\\[a-zA-Z]+\*?|\\[^a-zA-Z]|\S/g) || [];
    let i = 0;
    const skip = () => {
      while (SKIP.has(T[i])) T[i++] === '\\left' && T[i] === '.' ? i++ : 0;
    };
    const opt = () => {
      if (T[i] !== '[') return '';
      let s = '';
      i++;
      while (i < T.length && T[i] !== ']') s += T[i++];
      i++;
      return s;
    };
    /* one argument: {...} or a single symbol */
    function arg() {
      skip();
      if (T[i] === '{') {
        i++;
        const s = seq('}');
        i++;
        return s;
      }
      if (T[i] === undefined) throw Error(tr('Something is missing at the end'));
      const start = i;
      if (T[i][0] === '\\') {
        const s = piece();
        return s;
      }
      i = start + 1;
      return T[start];
    }
    const isFun = (t) => t in FUN || t in RECIP;
    function call(name, recip) {
      let pow = '',
        base = '';
      for (;;) {
        skip();
        if (T[i] === '^') (i++, (pow = arg()));
        else if (T[i] === '_' && name === 'log') (i++, (base = arg()));
        else break;
      }
      let a;
      if (T[i] === '(') {
        i++;
        a = seq(')');
        if (T[i] === ')') i++;
      } else if (T[i] === '{') a = arg();
      else a = seq(null, true);
      if (!a) throw Error(tr('{name} needs something after it, as in {name}(x)', { name }));
      const trig = /^(sin|cos|tan)$/.test(name),
        back = (s) => (degrees ? `(${s}*(180/pi))` : s);
      let s = trig && degrees ? `${name}((${a})${RAD()})` : /^a(sin|cos|tan)$/.test(name) ? back(`${name}(${a})`) : `${name}(${a})`;
      if (base) s = `(ln(${a})/ln(${base}))`;
      if (recip) s = `(1/${s})`;
      if (pow === '-1' && !recip && trig) return ' ' + back(`a${name}(${a})`);
      return pow ? ` (${s})^(${pow})` : ' ' + s;
    }
    function name() {
      skip();
      if (T[i] !== '{') return T[i++] || '';
      let s = '',
        deep = 0;
      for (;;) {
        const t = T[i++];
        if (t === undefined) break;
        if (t === '{') deep++;
        else if (t === '}') {
          if (!--deep) break;
        } else if (!/^\\(hat|vec|mathbf|boldsymbol|bm|mathrm)$/.test(t)) s += t;
      }
      return s.replace('\\imath', 'i').replace('\\jmath', 'j');
    }
    function piece() {
      const t = T[i++];
      if (SKIP.has(t)) return '';
      if (/^\\[dt]?frac$/.test(t)) return `((${arg()})/(${arg()}))`;
      if (t === '\\sqrt') {
        const n = opt();
        return n ? ` root(${arg()},${n})` : ` sqrt(${arg()})`;
      }
      if (t === '\\binom') return ` binom(${arg()},${arg()})`;
      if (isFun(t)) return call(FUN[t] || RECIP[t], t in RECIP);
      if (t === '\\sum' || t === '\\prod') {
        let lo, hi;
        for (;;) {
          skip();
          if (T[i] === '_') (i++, (lo = arg()));
          else if (T[i] === '^') (i++, (hi = arg()));
          else break;
        }
        const m = /^\s*([a-zA-Z])\s*=(.+)$/.exec(lo || '');
        if (!m || !hi) throw Error(tr('A sum needs a start and an end, as in i = 1 to n'));
        return ` ${t.slice(1)}(${m[1]},${m[2]},${hi},${seq(null, true, true)})`;
      }
      if (/^\\(operatorname\*?|mathrm|text|mathit)$/.test(t)) {
        const n = name();
        return Formula.names.includes(n) && n !== 'e' && n !== 'pi' ? call(n) : n;
      }
      if (/^\\(mathbf|hat|vec|boldsymbol|bm)$/.test(t)) {
        const n = name();
        return UNIT[n] || n;
      }
      if (t === '\\pi') return ' pi ';
      if (t === '\\exponentialE') return ' e ';
      if (t === '\\differentialD') return 'd';
      if (t === '\\imaginaryI') return 'i';
      if (t === '\\infty') return '(1/0)';
      if (t === '\\degree') return degrees ? '*1' : '*(pi/180)';
      if (t === '\\cdot' || t === '\\times' || t === '\\ast') return '*';
      if (t === '\\div') return '/';
      if (/^\\(langle|lang)$/.test(t)) return '⟨';
      if (/^\\(rangle|rang)$/.test(t)) return '⟩';
      if (/^\\(le|leq|leqslant)$/.test(t)) return '≤';
      if (/^\\(ge|geq|geqslant)$/.test(t)) return '≥';
      if (t === '\\lt') return '<';
      if (t === '\\gt') return '>';
      if (t === '\\{' || t === '\\lbrace') return '(';
      if (t === '\\}' || t === '\\rbrace') return ')';
      if (t === '\\placeholder') {
        arg();
        throw Error(tr('Fill in the empty box'));
      }
      if (t === '|' || /^\\[lr]?vert$/.test(t)) {
        const s = seq('|');
        i++;
        return ` abs(${s})`;
      }
      if (t[0] === '\\') {
        const g = GREEK[t.slice(1)];
        if (g) return g;
        throw Error(tr('{t} can’t be drawn yet', { t }));
      }
      return t;
    }
    /* close: stop there. term: stop at the end of a product, for "sin 2x" and sums. loop: a sum's body may hold functions */
    function seq(close, term, loop) {
      let out = '';
      const n0 = i;
      for (;;) {
        skip();
        const t = T[i];
        if (t === undefined) {
          if (close === '}') throw Error(tr('A closing brace is missing'));
          return out;
        }
        if (close && (t === close || (close === '|' && /^\\[lr]?vert$/.test(t)))) return out;
        if (
          term &&
          (/^([+\-=,)}<>|\]]|\\right|\\rangle|\\leq?(?:slant)?|\\geq?(?:slant)?|\\lt|\\gt|\\rvert|\\\\|&)$/.test(t) ||
            (!loop && (t === '\\cdot' || t === '\\times' || (out && isFun(t)))))
        ) {
          if (t !== '-' || out) return out;
        }
        if (t === '{') {
          i++;
          out += `(${seq('}')})`;
          i++;
          continue;
        }
        if (t === '(') {
          i++;
          out += `(${seq(')')})`;
          if (T[i] !== ')') throw Error(tr('A closing bracket is missing'));
          i++;
          continue;
        }
        if (t === '^') {
          i++;
          out += `^(${arg()})`;
          continue;
        }
        if (t === "'") throw Error(tr('Derivatives can’t be drawn yet'));
        if (t === '_') {
          i++;
          const s = arg();
          out += /^\d+$/.test(s) ? [...s].map((d) => '₀₁₂₃₄₅₆₇₈₉'[d]).join('') : '_' + s;
          continue;
        }
        if (/^[a-zA-Z]$/.test(t)) {
          /* names typed letter by letter, such as fib(n) */
          let j = i,
            run = '';
          while (/^[a-zA-Z]$/.test(T[j] || '')) run += T[j++];
          const word = WORDS.find(
            (w) => run.startsWith(w) && (w === 'pi' || ['(', '\\left'].includes(T[i + w.length]) || T[i + w.length] === '{'),
          );
          if (word) {
            i += word.length;
            out += word === 'pi' ? ' pi ' : call(word);
            continue;
          }
        }
        out += piece();
        if (i === n0) return out;
      }
    }
    const s = seq();
    if (i < T.length) throw Error(tr('There is an extra bracket'));
    return s.trim();
  }

  /* splits at commas (or =) that are not inside brackets */
  function split(s, at) {
    const out = [''];
    let deep = 0;
    for (const c of s) {
      if ('(⟨'.includes(c)) deep++;
      if (')⟩'.includes(c)) deep--;
      if (c === at && !deep) out.push('');
      else out[out.length - 1] += c;
    }
    return out;
  }
  const wrapped = (s, a, b) =>
    s[0] === a &&
    s.at(-1) === b &&
    [...s].reduce((d, c, i, all) => (d < 0 ? d : (d += c === a ? 1 : c === b ? -1 : 0) === 0 && i < all.length - 1 ? -1 : d), 0) === 0;
  const free = (s) => Formula.parse(s).free;
  /* the i, j and k parts of "3i - 2j" */
  const part = (s, n) =>
    s.replace(/[A-Za-z]+|[ıȷĸ]/g, (w) =>
      UNITS.includes(w)
        ? UNITS.indexOf(w) === n
          ? '(1)'
          : '(0)'
        : Formula.names.includes(w)
          ? w
          : w.replace(/[ijk]/g, (c) => ('ijk'.indexOf(c) === n ? '(1)' : '(0)')),
    );
  const UNITS = 'ıȷĸ';

  /* "1 < x <= 3" becomes conditions that hold where they are positive */
  function chain(s) {
    const bits = [''],
      ops = [];
    let deep = 0;
    for (const c of s) {
      if ('(⟨'.includes(c)) deep++;
      if (')⟩'.includes(c)) deep--;
      if (!deep && '<>≤≥'.includes(c)) (ops.push(c), bits.push(''));
      else bits[bits.length - 1] += c;
    }
    if (!ops.length) return null;
    if (bits.some((b) => !b.trim())) throw Error(tr('One side of the inequality is empty'));
    if (bits.some((b) => b.includes('='))) throw Error(tr('Use either an equals sign or an inequality'));
    return ops.map((o, i) => {
      const [a, b] = '<≤'.includes(o) ? [bits[i], bits[i + 1]] : [bits[i + 1], bits[i]];
      return { f: `(${b})-(${a})`, strict: '<>'.includes(o), at: '<≤'.includes(o) ? 0 : 1, sides: [bits[i].trim(), bits[i + 1].trim()] };
    });
  }
  const conds = (s) =>
    split(s, ',').flatMap(
      (x) =>
        chain(x) ||
        (() => {
          throw Error(tr('Inside the braces, write a condition such as 0 < x < 2'));
        })(),
    );
  /* a condition in braces after an expression limits where it is drawn, as in y = x^2 {0 < x < 2} */
  function limit(src) {
    const end = /(?:\\right\s*)?(?:\\\}|\\rbrace)\s*$/.exec(src);
    if (!end) return null;
    const from = Math.max(src.lastIndexOf('\\{', end.index - 1), src.lastIndexOf('\\lbrace', end.index - 1));
    if (from < 1) return null;
    const inner = src.slice(from, end.index).replace(/^\\(\{|lbrace)/, ''),
      before = src
        .slice(0, from)
        .replace(/\\left\s*$/, '')
        .trim();
    return before && /[<>]|\\(lt|gt|leq?|geq?|leqslant|geqslant)(?![a-z])/.test(inner) ? [before, inner] : null;
  }
  function read(latex, dim) {
    let src = String(latex).trim(),
      m;
    const lim = [];
    if (!src) throw Error(tr('Type an expression first'));
    while ((m = limit(src))) (lim.unshift(...conds(plain(m[1]))), (src = m[0]));
    const r = core(src, dim);
    /* the angles of a parametric surface are in degrees already */
    for (const c of lim) if (!r.dom) c.f = angles(c.f, dim);
    if (!lim.length) return r;
    const own = [...(dim === 3 ? ['x', 'y', 'z', 'ρ', 'φ'] : ['x', 'y']), 'r', 'θ', ...Object.keys(r.dom || {}), ...(r.var ? [r.var] : [])];
    return {
      ...r,
      cond: [...(r.cond || []), ...lim],
      vars: [...new Set([...r.vars, ...lim.flatMap((c) => free(c.f)).filter((c) => !own.includes(c))])],
      kind: r.kind + (r.type === 'region' ? '' : ', limited'),
    };
  }
  function core(src, dim) {
    let name = '',
      comps = null,
      shape = '',
      body;
    const mat =
      /^(?:([^=]*)=)?\s*(?:\\left[([]?)?\s*\\begin\{(?:[bpvB]?matrix|smallmatrix|array)\}(?:\{[^}]*\})?([\s\S]*?)\\end\{[a-zA-Z]*\}\s*(?:\\right[)\]]?)?\s*$/.exec(
        src,
      );
    if (mat) {
      comps = mat[2]
        .split(/\\\\|&/)
        .map((c) => c.trim())
        .filter(Boolean)
        .map(plain);
      shape = 'vector';
      name = mat[1] ? plain(mat[1]) : '';
    } else {
      let s = plain(src.replace(/[.;]\s*$/, ''));
      /* typed as <1, 2> */
      s = s.replace(/(^|=)\s*<([^<>]*)>$/, '$1⟨$2⟩');
      const parts = split(s, ',').map((x) => x.trim());
      if (/[<>≤≥]/.test(s)) {
        const S = dim === 3 ? ['x', 'y', 'z', 'r', 'θ', 'ρ', 'φ'] : ['x', 'y', 'r', 'θ'],
          cond = parts.flatMap(
            (x) =>
              chain(angles(x, dim)) ||
              (() => {
                throw Error(tr('Write each condition as an inequality, as in x > 0, y > 0'));
              })(),
          ),
          f = [...new Set(cond.flatMap((c) => free(c.f)))];
        if (!f.some((c) => S.includes(c)))
          throw Error(dim === 3 ? tr('This has no x, y or z to shade') : tr('This has no x or y to shade'));
        return {
          type: 'region',
          cond,
          kind: cond.some((c) => c.strict) ? tr('Inequality, edge not included') : tr('Inequality'),
          vars: f.filter((c) => !S.includes(c)),
        };
      }
      const sides = split(s, '=').map((x) => x.trim());
      if (sides.length > 2) throw Error(tr('Use one equals sign'));
      if (sides.some((x) => !x)) throw Error(tr('One side of the equation is empty'));
      body = sides.at(-1);
      const lhs = sides.length > 1 ? sides[0] : '',
        named = /^[A-Za-zρθφ][₀-₉]*(\([^()]*\))?$/.test(lhs) || /^[ıȷĸ]?$/.test(lhs);
      const many = split(body, ',').map((x) => x.trim());
      if (wrapped(body, '⟨', '⟩')) ((comps = split(body.slice(1, -1), ',')), (shape = 'vector'), (name = lhs));
      else if (many.length > 1 && many.every((x) => wrapped(x, '(', ')') && split(x.slice(1, -1), ',').length > 1))
        return points(
          many.map((x) => split(x.slice(1, -1), ',')),
          lhs,
          dim,
        );
      else if (wrapped(body, '(', ')') && split(body.slice(1, -1), ',').length > 1)
        ((comps = split(body.slice(1, -1), ',')), (shape = 'point'), (name = lhs));
      else if (many.length > 1) throw Error(tr('Put the coordinates in brackets, as in (1, 2)'));
      else if (
        named &&
        (/[ıȷĸ]/.test(body) ||
          (/^[^=]*$/.test(body) &&
            (() => {
              try {
                const f = free(body.replace(/[ıȷĸ]/g, '1'));
                return (f.includes('i') && f.includes('j')) || (f.includes('j') && f.includes('k'));
              } catch {
                return false;
              }
            })()))
      ) {
        comps = Array.from({ length: /[ĸ]/.test(body) || dim === 3 ? 3 : 2 }, (_, n) => part(body, n));
        shape = 'vector';
        name = lhs;
      } else return equation(lhs, body, dim);
    }
    comps = comps.map((c) => c.trim());
    const what = shape === 'point' ? 'point' : 'vector';
    if (comps.length !== dim)
      throw Error(
        tr(
          what === 'vector' ? 'A vector here needs {n} numbers, and this has {has}' : 'A point here needs {n} numbers, and this has {has}',
          {
            n: dim,
            has: comps.length,
          },
        ),
      );
    const f = [...new Set(comps.flatMap(free))],
      axes = dim === 3 ? ['x', 'y', 'z'] : ['x', 'y'];
    name = name.replace(/\(.*/, '');
    if (shape === 'vector' && f.some((c) => axes.includes(c)))
      return { type: 'field', comps, name, kind: 'Vector field', vars: f.filter((c) => !axes.includes(c)) };
    if (f.includes('t'))
      return { type: 'param', comps, name, kind: 'Parametric curve', dom: { t: [0, TURN()] }, vars: f.filter((c) => c !== 't') };
    if (dim === 3 && f.includes('u') && f.includes('v'))
      return {
        type: 'param',
        comps,
        name,
        kind: 'Parametric surface',
        dom: { u: [0, TURN()], v: [0, TURN()] },
        vars: f.filter((c) => !'uv'.includes(c)),
      };
    if (f.some((c) => axes.includes(c))) throw Error(tr('A point can’t use x or y. For a vector field, write ⟨-y, x⟩'));
    return shape === 'point'
      ? { type: 'dots', pts: [comps], name, kind: 'Point', vars: f }
      : { type: 'vector', comps, name, kind: 'Vector', vars: f };
  }
  function points(list, name, dim) {
    if (list.some((p) => p.length !== dim)) throw Error(tr('Each point here needs {dim} numbers', { dim }));
    return { type: 'dots', pts: list, name, kind: 'Points', vars: [...new Set(list.flat().flatMap(free))] };
  }
  function equation(lhs, body, dim) {
    const f = free(body),
      has = (c) => f.includes(c),
      less = (...c) => f.filter((x) => !c.includes(x));
    const seqn = /^([A-Za-z])_\(?([a-z])\)?$/.exec(lhs);
    if (seqn) {
      if (dim === 3) throw Error(tr('Sequences can be drawn in a 2D model'));
      return { type: 'points', expr: body, var: seqn[2], from: 0, to: 12, as: 'dots', kind: 'Sequence', vars: less(seqn[2]) };
    }
    if (/_/.test(lhs + body)) throw Error(tr('Only numbers can be used as a subscript here'));
    const fn = /^[A-Za-z][₀-₉]*\(([^()]*)\)$/.exec(lhs),
      args = fn ? fn[1].split(',').map((x) => x.trim()) : [];
    if (fn && !args.every((a) => /^[a-zθφ]$/.test(a))) throw Error(tr('Write the left side like f(x)'));
    if (/^[A-Za-zα-ω][₀-₉]*$/.test(lhs) && !f.length && !['x', 'y', 'r', 'θ', ...(dim === 3 ? ['z', 'ρ', 'φ'] : [])].includes(lhs))
      return { type: 'assign', key: lhs, expr: body, vars: [], kind: 'Value' };
    if (dim === 2) {
      if (lhs === 'θ' && !has('x') && !has('y') && !has('r'))
        return {
          type: 'param',
          comps: [`t*cos((${body})${RAD()})`, `t*sin((${body})${RAD()})`],
          dom: { t: [-20, 20] },
          kind: 'Polar',
          vars: f,
        };
      if ((lhs === 'r' && !has('r') && !has('x') && !has('y')) || (!lhs && has('θ') && !has('x')) || (fn && args[0] === 'θ'))
        return { type: 'polar', expr: angles(body, 2), kind: 'Polar', vars: less('θ') };
      if (lhs === 'x' && !has('x') && has('y')) return { type: 'curveY', expr: body, kind: 'Equation', vars: less('y') };
      if ((lhs === 'y' && !has('y') && !has('θ') && !has('r')) || (fn && args.length === 1))
        return { type: 'curve', expr: fn && args[0] !== 'x' ? swap(body, args[0], 'x') : body, kind: 'Equation', vars: less('x', ...args) };
      if (!lhs) {
        if (has('y')) throw Error(tr('Add an equals sign, as in x^2 + y^2 = 4'));
        return { type: 'curve', expr: body, kind: 'Equation', vars: less('x') };
      }
      const all = [...new Set([...f, ...free(lhs)])];
      if (!all.some((c) => ['x', 'y', 'r', 'θ'].includes(c))) throw Error(tr('This has no x, y, r or θ to draw'));
      return {
        type: 'implicit',
        expr: angles(`(${lhs})-(${body})`, 2),
        kind: 'Equation',
        vars: all.filter((c) => !['x', 'y', 'r', 'θ'].includes(c)),
      };
    }
    const S = ['x', 'y', 'z', 'r', 'θ', 'ρ', 'φ'],
      only = (...ok) => f.every((c) => !S.includes(c) || ok.includes(c));
    if (lhs === 'ρ' && only('θ', 'φ'))
      return {
        type: 'param',
        comps: [`(${body})*sin(φ${RAD()})*cos(θ${RAD()})`, `(${body})*sin(φ${RAD()})*sin(θ${RAD()})`, `(${body})*cos(φ${RAD()})`],
        dom: { θ: [0, TURN()], φ: [0, degrees ? 180 : 'pi'] },
        kind: 'Spherical',
        vars: less('θ', 'φ'),
      };
    if (lhs === 'φ' && only())
      return {
        type: 'param',
        comps: [`v*sin((${body})${RAD()})*cos(u${RAD()})`, `v*sin((${body})${RAD()})*sin(u${RAD()})`, `v*cos((${body})${RAD()})`],
        dom: { u: [0, TURN()], v: [0, 5] },
        kind: 'Spherical',
        vars: f,
      };
    if (lhs === 'θ' && only())
      return {
        type: 'param',
        comps: [`u*cos((${body})${RAD()})`, `u*sin((${body})${RAD()})`, 'v'],
        dom: { u: [0, 5], v: [-5, 5] },
        kind: 'Cylindrical',
        vars: f,
      };
    if (lhs === 'r' && only('θ', 'z'))
      return {
        type: 'param',
        comps: [`(${swap(body, 'z', 'v')})*cos(θ${RAD()})`, `(${swap(body, 'z', 'v')})*sin(θ${RAD()})`, 'v'],
        dom: { θ: [0, TURN()], v: [-3, 3] },
        kind: 'Cylindrical',
        vars: less('θ', 'z'),
      };
    if ((!lhs || lhs === 'z' || (fn && args.join() === 'x,y')) && only('x', 'y', 'r', 'θ'))
      return { type: 'surface', expr: angles(body, 3), axis: 2, kind: 'Surface', vars: less('x', 'y', 'r', 'θ') };
    if (lhs === 'y' && only('x', 'z')) return { type: 'surface', expr: body, axis: 1, kind: 'Surface', vars: less('x', 'z') };
    if (lhs === 'x' && only('y', 'z')) return { type: 'surface', expr: body, axis: 0, kind: 'Surface', vars: less('y', 'z') };
    if (!lhs) throw Error(tr('Add an equals sign, as in x^2 + y^2 + z^2 = 9'));
    const all = [...new Set([...f, ...free(lhs)])];
    if (!all.some((c) => S.includes(c))) throw Error(tr('This has no x, y or z to draw'));
    return { type: 'implicit3', expr: angles(`(${lhs})-(${body})`, 3), kind: 'Surface', vars: all.filter((c) => !S.includes(c)) };
  }
  const swap = (s, a, b) =>
    s
      .replace(/[A-Za-z]+/g, (w) => (Formula.names.includes(w) ? w : w.replaceAll(a, b)))
      .replaceAll(a.length === 1 && /[θφ]/.test(a) ? a : '\u0000', b);
  /* reading is repeated on every frame of a moving slider, so results are kept */
  const memo = new Map();
  const get = (latex, dim, deg = false) => {
    const k = dim + (deg ? '°' : '') + latex;
    if (!memo.has(k)) {
      if (memo.size > 800) memo.clear();
      let r;
      try {
        degrees = deg;
        r = { ok: read(latex, dim) };
      } catch (e) {
        r = { err: e.message };
      } finally {
        degrees = false;
      }
      memo.set(k, r);
    }
    const r = memo.get(k);
    if (r.err) throw Error(r.err);
    return r.ok;
  };
  return {
    plain(latex, deg = false) {
      degrees = deg;
      try {
        return plain(latex);
      } finally {
        degrees = false;
      }
    },
    read: get,
  };
})();
