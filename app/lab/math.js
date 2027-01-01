/* Reads formulas such as "a sin(x) + 2^n" without eval, so the same code can run under the desktop app's rules. */
const Formula = (() => {
  const fact = (n) => {
    if (n < 0 || n !== Math.floor(n)) return NaN;
    let r = 1;
    for (let i = 2; i <= n && r < Infinity; i++) r *= i;
    return r;
  };
  const binom = (n, k) => {
    if (k < 0 || k !== Math.floor(k)) return 0;
    let r = 1;
    for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
    return Number.isInteger(n) ? Math.round(r) : r;
  };
  const fib = (n) => {
    let a = 0,
      b = 1;
    for (let i = 0; i < Math.min(Math.floor(n), 1400); i++) [a, b] = [b, a + b];
    return n < 0 ? NaN : a;
  };
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const FN = {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    asin: Math.asin,
    acos: Math.acos,
    atan: Math.atan,
    sinh: Math.sinh,
    cosh: Math.cosh,
    tanh: Math.tanh,
    exp: Math.exp,
    ln: Math.log,
    log: Math.log10,
    sqrt: Math.sqrt,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    sign: Math.sign,
    min: Math.min,
    max: Math.max,
    mod: (a, b) => ((a % b) + b) % b,
    gcd: (a, b) => gcd(Math.round(a), Math.round(b)),
    binom,
    fact,
    fib,
    root: (x, n) => (x < 0 && n % 2 ? -Math.pow(-x, 1 / n) : Math.pow(x, 1 / n)),
  };
  const CONST = { pi: Math.PI, e: Math.E };
  const LOOP = { sum: [0, (a, b) => a + b], prod: [1, (a, b) => a * b] };

  function parse(text) {
    const src = String(text)
      .replace(/·|×|\*\*/g, (m) => (m === '**' ? '^' : '*'))
      .replace(/−/g, '-')
      .replace(/π/g, 'pi');
    const toks = [];
    const re = /\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-zα-ω][₀-₉]+|[α-ω]|[A-Za-z]+(?![₀-₉])|[A-Za-z])|([-+*/^!(),]))/y;
    let at = 0;
    while (src.slice(at).trim()) {
      re.lastIndex = at;
      const m = re.exec(src);
      if (!m) throw Error(tr('“{sign}” isn’t something a formula can use', { sign: src.slice(at).trim()[0] }));
      at = re.lastIndex;
      if (m[1]) toks.push({ n: +m[1] });
      else if (m[3]) toks.push({ op: m[3] });
      else if (Object.hasOwn(FN, m[2]) || Object.hasOwn(CONST, m[2]) || Object.hasOwn(LOOP, m[2])) toks.push({ id: m[2] });
      else if (/[₀-₉]/.test(m[2])) toks.push({ id: m[2] });
      else for (const c of m[2]) toks.push({ id: c });
    }
    let i = 0;
    const free = new Set();
    const is = (op) => toks[i]?.op === op;
    const need = (op) => {
      if (!is(op))
        throw Error(toks[i] ? tr('Expected “{sign}”', { sign: op }) : tr('The formula ends too early, before a “{sign}”', { sign: op }));
      i++;
    };
    const add = () => {
      let a = mul();
      while (is('+') || is('-')) {
        const op = toks[i++].op,
          l = a,
          r = mul();
        a = op === '+' ? (v) => l(v) + r(v) : (v) => l(v) - r(v);
      }
      return a;
    };
    const mul = () => {
      let a = neg();
      for (;;) {
        const l = a;
        if (is('*') || is('/')) {
          const op = toks[i++].op,
            r = neg();
          a = op === '*' ? (v) => l(v) * r(v) : (v) => l(v) / r(v);
        } else if (toks[i] && (!toks[i].op || is('('))) {
          const r = pow();
          a = (v) => l(v) * r(v);
        } else return a;
      }
    };
    const neg = () => {
      if (is('-')) {
        i++;
        const a = neg();
        return (v) => -a(v);
      }
      if (is('+')) i++;
      return pow();
    };
    const pow = () => {
      let a = atom();
      while (is('!')) {
        i++;
        const b = a;
        a = (v) => fact(b(v));
      }
      if (is('^')) {
        i++;
        const b = a,
          p = neg();
        return (v) => Math.pow(b(v), p(v));
      }
      return a;
    };
    const atom = () => {
      const t = toks[i++];
      if (!t) throw Error(tr('The formula ends too early'));
      if ('n' in t) return () => t.n;
      if (t.op === '(') {
        const a = add();
        need(')');
        return a;
      }
      if (t.op) throw Error(tr('“{sign}” is missing something before it', { sign: t.op }));
      if (Object.hasOwn(CONST, t.id)) return () => CONST[t.id];
      if (Object.hasOwn(LOOP, t.id)) {
        const [start, join] = LOOP[t.id];
        need('(');
        const v = toks[i++]?.id;
        if (!v) throw Error(tr('{name} needs a letter first, as in {name}(i, 1, n, i^2)', { name: t.id }));
        need(',');
        const a = add();
        need(',');
        const b = add();
        need(',');
        const had = free.has(v),
          body = add();
        if (!had) free.delete(v);
        need(')');
        return (env) => {
          const inner = { ...env },
            end = Math.min(b(env), a(env) + 5000);
          let r = start;
          for (let k = a(env); k <= end; k++) {
            inner[v] = k;
            r = join(r, body(inner));
          }
          return r;
        };
      }
      if (Object.hasOwn(FN, t.id)) {
        need('(');
        const args = [add()];
        while (is(',')) {
          i++;
          args.push(add());
        }
        need(')');
        const f = FN[t.id];
        return args.length === 1 ? (v) => f(args[0](v)) : (v) => f(...args.map((a) => a(v)));
      }
      free.add(t.id);
      return (v) => (v[t.id] === undefined ? NaN : v[t.id]);
    };
    if (!toks.length) throw Error(tr('Type a formula first'));
    const run = add();
    if (i < toks.length) throw Error(tr('“{sign}” isn’t expected there', { sign: toks[i].op ?? toks[i].id ?? toks[i].n }));
    return { run, free: [...free] };
  }
  const cache = new Map();
  const get = (text) => {
    if (typeof text === 'function') return { run: text, free: [] };
    if (!cache.has(text)) cache.set(text, parse(text));
    return cache.get(text);
  };
  return {
    names: [...Object.keys(FN), ...Object.keys(CONST), ...Object.keys(LOOP)],
    parse: get,
    value: (text, env) => (typeof text === 'number' ? text : get(typeof text === 'function' ? text : String(text)).run(env)),
  };
})();
