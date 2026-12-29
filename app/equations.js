/* Turns a highlighted passage back into text with LaTeX. A PDF only says which letters are where, so the equations are
   read from the places, sizes and fonts of the letters, and from the lines drawn between them (fraction bars and roots). */
const Equations = (() => {
  const LETTERS = /CMMI|MathI|MathematicalPi|MTMI|EURM|TXMI|PXMI|LMMI|STIX.*Math|CambriaMath|XITSMath/i;
  const SIGNS = /CMSY|CMBSY|CMEX|MathSy|MathEx|MSAM|MSBM|EUFM|EUFB|RSFS|MTSY|MTEX|LMSY|LMEX|TXSY|TXEX|STMARY|^Symbol|ESINT/i;
  const ALPHABET = [
    [/MSBM/i, 'mathbb'],
    [/CMSY|CMBSY|LMSY|MathSy/i, 'mathcal'],
    [/RSFS/i, 'mathscr'],
    [/EUF/i, 'mathfrak'],
  ];
  const BIG = {
    '∑': 'sum',
    '∏': 'prod',
    '∐': 'coprod',
    '⋃': 'bigcup',
    '⋂': 'bigcap',
    '⋁': 'bigvee',
    '⋀': 'bigwedge',
    '⨁': 'bigoplus',
    '⨂': 'bigotimes',
    '∫': 'int',
    '∮': 'oint',
  };
  const WORDS =
    'sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh log ln lg exp lim max min sup inf gcd det dim ker deg Pr arg hom'.split(
      ' ',
    );
  const NAMES = {
    '−': '-', '–': '-', '·': '\\cdot ', '⋅': '\\cdot ', '×': '\\times ', '÷': '\\div ', '±': '\\pm ', '∓': '\\mp ', '∗': '*',
    '≤': '\\le ', '≥': '\\ge ', '⩽': '\\le ', '⩾': '\\ge ', '≠': '\\ne ', '≡': '\\equiv ', '≈': '\\approx ', '∼': '\\sim ', '≃': '\\simeq ', '≅': '\\cong ', '∝': '\\propto ',
    '≪': '\\ll ', '≫': '\\gg ', '≺': '\\prec ', '≻': '\\succ ', '∈': '\\in ', '∉': '\\notin ', '∋': '\\ni ', '⊂': '\\subset ', '⊃': '\\supset ', '⊆': '\\subseteq ', '⊇': '\\supseteq ',
    '∪': '\\cup ', '∩': '\\cap ', '∖': '\\setminus ', '∅': '\\emptyset ', '∧': '\\wedge ', '∨': '\\vee ', '¬': '\\neg ', '∀': '\\forall ', '∃': '\\exists ', '∄': '\\nexists ',
    '→': '\\to ', '←': '\\leftarrow ', '↔': '\\leftrightarrow ', '⇒': '\\Rightarrow ', '⇐': '\\Leftarrow ', '⇔': '\\Leftrightarrow ', '↦': '\\mapsto ', '⟶': '\\longrightarrow ', '↑': '\\uparrow ', '↓': '\\downarrow ',
    '∞': '\\infty ', '∂': '\\partial ', '∇': '\\nabla ', '…': '\\ldots ', '⋯': '\\cdots ', '⋮': '\\vdots ', '⋱': '\\ddots ', '∘': '\\circ ', '◦': '\\circ ', '•': '\\bullet ', '⊕': '\\oplus ', '⊗': '\\otimes ',
    '∣': '\\mid ', '∤': '\\nmid ', '∥': '\\parallel ', '⊥': '\\perp ', '⟨': '\\langle ', '⟩': '\\rangle ', '〈': '\\langle ', '〉': '\\rangle ', '⌊': '\\lfloor ', '⌋': '\\rfloor ', '⌈': '\\lceil ', '⌉': '\\rceil ', '‖': '\\Vert ',
    '′': '\\prime ', 'ℓ': '\\ell ', 'ℜ': '\\Re ', 'ℑ': '\\Im ', 'ℵ': '\\aleph ', '□': '\\square ', '◻': '\\square ', '△': '\\triangle ', '⋆': '\\star ', '†': '\\dagger ', '∠': '\\angle ', '√': '\\surd ',
    α: '\\alpha ', β: '\\beta ', γ: '\\gamma ', δ: '\\delta ', ε: '\\varepsilon ', ϵ: '\\epsilon ', ζ: '\\zeta ', η: '\\eta ', θ: '\\theta ', ϑ: '\\vartheta ', ι: '\\iota ', κ: '\\kappa ', λ: '\\lambda ', μ: '\\mu ', µ: '\\mu ', ν: '\\nu ', ξ: '\\xi ',
    π: '\\pi ', ϖ: '\\varpi ', ρ: '\\rho ', ϱ: '\\varrho ', σ: '\\sigma ', ς: '\\varsigma ', τ: '\\tau ', υ: '\\upsilon ', φ: '\\varphi ', ϕ: '\\phi ', χ: '\\chi ', ψ: '\\psi ', ω: '\\omega ',
    Γ: '\\Gamma ', Δ: '\\Delta ', '∆': '\\Delta ', Θ: '\\Theta ', Λ: '\\Lambda ', Ξ: '\\Xi ', Π: '\\Pi ', Σ: '\\Sigma ', Υ: '\\Upsilon ', Φ: '\\Phi ', Ψ: '\\Psi ', Ω: '\\Omega ', '\u2126': '\\Omega ',
    '{': '\\{', '}': '\\}', '%': '\\%', '#': '\\#', '&': '\\&', _: '\\_', $: '\\$', '~': '\\sim ', '^': '\\hat{}', '\\': '\\backslash ',
  }; // prettier-ignore
  const ACCENTS = { ˆ: 'hat', '¯': 'bar', '˜': 'tilde', '˙': 'dot', '¨': 'ddot', '⃗': 'vec', ˇ: 'check' };
  const STRUCK = /^(?:[\u0001-\u001f]|\u0338)$/;
  /* the parts that very tall brackets are built from */
  const BUILT = { '(': '⎛⎜⎝', ')': '⎞⎟⎠', '[': '⎡⎢⎣', ']': '⎤⎥⎦', '{': '⎧⎨⎩⎪', '}': '⎫⎬⎭' };
  const isMath = (c) => c in NAMES && !/[–%#&_$~^\\•†]/.test(c);
  const open = '([{⟨⌊⌈',
    shut = ')]}⟩⌋⌉';

  const mid = (a) => (a.x + a.r) / 2;
  const over = (a, b) => Math.min(a.r, b.r) - Math.max(a.x, b.x);
  const box = (l) => ({ x: Math.min(...l.map((p) => p.x)), r: Math.max(...l.map((p) => p.r)) });

  function letter(c, font, plain) {
    if (/[A-Za-z]/.test(c)) {
      const a = !plain && ALPHABET.find(([f]) => f.test(font));
      return a && /[A-Zk]/.test(c) ? `\\${a[1]}{${c}}` : c;
    }
    return NAMES[c] ?? (c.charCodeAt(0) < 128 ? c : c === ' ' ? ' ' : /\p{L}/u.test(c) ? `\\text{${c}}` : null);
  }

  /* pieces: { s, x, r, y, h, font }, with y the baseline, growing down the page. rules: { x, r, y }, the horizontal lines */
  function read(pieces, rules = []) {
    let unsure = false,
      lost = 0;
    pieces = pieces.filter((p) => p.s.trim()).map((p) => ({ ...p, s: p.s.replace(/\s+/g, ' ') }));
    if (!pieces.length) return { text: '', unsure };
    /* the size of the passage's own letters */
    const sizes = new Map();
    for (const p of pieces) sizes.set(Math.round(p.h * 2) / 2, (sizes.get(Math.round(p.h * 2) / 2) || 0) + p.s.length);
    const H = Math.max(...[...sizes].filter(([, n]) => n >= Math.max(...sizes.values()) * 0.3).map(([h]) => h));
    /* a very tall bracket is built from parts, one above the other. It is read as one bracket */
    for (const [sign, those] of Object.entries(BUILT)) {
      for (let p; (p = pieces.find((q) => those.includes(q.s.trim()[0])));) {
        const all = pieces.filter(
          (q) => [...q.s.trim()].every((c) => those.includes(c)) && Math.abs(q.x - p.x) < 0.3 * H && Math.abs(q.y - p.y) < 9 * H,
        );
        const ys = all.map((q) => q.y);
        pieces = pieces.filter((q) => q !== p && !all.includes(q));
        pieces.push({ ...p, s: sign, y: (Math.min(...ys) + Math.max(...ys)) / 2, h: H, font: 'CMEX10' });
        if ('{}'.includes(sign)) unsure = true;
      }
    }
    const kind = (p) => (p.kind ??= LETTERS.test(p.font) ? 'letters' : SIGNS.test(p.font) ? 'signs' : 'words');
    const tall = (p) =>
      /EX(?=\d|$)|Extension/i.test(p.font) ||
      p.s.trim() === '√' ||
      (p.s.length === 1 && (p.s in BIG || (open + shut).includes(p.s)) && p.h > 1.25 * H);
    const flat = (p) => !tall(p) && !(p.s.trim() in BIG);

    /* the text lines: rows of full-size letters. A row closer to another than two lines of text ever are is part of a fraction */
    const rows = [];
    for (const p of pieces.filter((q) => flat(q) && q.h > 0.85 * H).sort((a, b) => a.y - b.y)) {
      const last = rows.at(-1);
      if (last && p.y - last.y < 0.3 * H) last.l.push(p);
      else rows.push({ y: p.y, l: [p] });
    }
    for (const r of rows) ((r.y = [...r.l].sort((a, b) => b.r - b.x - (a.r - a.x))[0].y), (r.w = r.l.reduce((s, p) => s + p.r - p.x, 0)));
    const bars = rules.filter((b) => b.r - b.x > 0.25 * H);
    /* the middle of a line is a little above its baseline, which is where its fraction bars are */
    const under = (p, b) => over(p, b) > 0.6 * (p.r - p.x);
    const fractions = bars.filter(
      (b) => !pieces.some((p) => p.s.trim().endsWith('√') && Math.abs(p.r - b.x) < 0.35 * H && Math.abs(p.y - b.y) < 1.5 * H),
    );
    const near = (r) => rows.filter((o) => o !== r && Math.abs(o.y - r.y) < 0.98 * H);
    const axis = rows.filter(
      (r) =>
        fractions.some((b) => Math.abs(b.y - (r.y - 0.25 * H)) < 0.12 * H && r.l.some((p) => over(p, b) <= 0)) &&
        (!near(r).length || near(r).some((o) => fractions.some((b) => o.l.some((p) => under(p, b)) && Math.abs(b.y - o.y) < 0.98 * H))),
    );
    /* a row with a bar just over or under it is the top or the bottom of a fraction */
    const part = (r) =>
      fractions.some((b) => r.l.some((p) => under(p, b)) && Math.abs(b.y - r.y) < 1.1 * H && Math.abs(b.y - (r.y - 0.25 * H)) > 0.2 * H);
    for (const r of rows)
      if (!axis.includes(r) && !part(r) && near(r).some((o) => o.y < r.y) && near(r).some((o) => o.y > r.y)) axis.push(r);
    const lines = rows.filter((r) => {
      if (axis.includes(r)) return true;
      const n = near(r);
      if (n.some((o) => axis.includes(o))) return false;
      if (n.length) return n.every((o) => r.w >= o.w);
      return !fractions.some(
        (b) => r.l.every((p) => under(p, b)) && Math.abs(b.y - r.y) < 1.2 * H && Math.abs(b.y - (r.y - 0.25 * H)) > 0.2 * H,
      );
    });
    /* a passage that is only a fraction, or only small letters */
    if (!lines.length) {
      const b = bars[0];
      lines.push({ y: b ? b.y + 0.25 * H : pieces.reduce((s, p) => s + p.y, 0) / pieces.length, l: [] });
    }
    /* small letters far from every line are a caption, a footnote or the top of the page, unless they belong to a sum or a fraction */
    const small = [];
    for (const p of pieces.filter((q) => flat(q) && q.h <= 0.85 * H).sort((a, b) => a.y - b.y)) {
      if (lines.some((l) => Math.abs(l.y - p.y) < 0.95 * H)) continue;
      if (pieces.some((q) => q.s.trim() in BIG && over(p, q) > -1.5 * H && Math.abs(q.y + 0.5 * H - p.y) < 1.9 * H)) continue;
      if (bars.some((b) => over(p, b) > 0 && Math.abs(b.y - p.y) < 1.6 * H)) continue;
      const last = small.at(-1);
      if (last && p.y - last.y < 0.3 * p.h) last.w += p.r - p.x;
      else small.push({ y: p.y, w: p.r - p.x, l: [], own: true });
    }
    lines.push(...small.filter((l) => l.w > 2 * H));
    lines.sort((a, b) => a.y - b.y);
    for (const l of lines) l.all = [];
    const put = (p, l) => {
      p.line = l;
      l.all.push(p);
    };
    for (const p of [...pieces].sort((a, b) => b.h - a.h)) {
      /* a tall sign hangs from its baseline, so its middle is lower */
      const y = tall(p) ? p.y + (p.s.trim() in BIG && p.h < 1.25 * H ? 0.45 : 0.6) * H : p.y;
      /* an index of an index goes with the letter before it */
      const letter =
        p.h < 0.62 * H &&
        pieces.find((q) => q.line && q.h > 1.2 * p.h && q.h < 0.85 * H && Math.abs(p.x - q.r) < 0.25 * H && Math.abs(p.y - q.y) < 0.45 * H);
      if (letter) {
        put(p, letter.line);
        continue;
      }
      /* what is written above and below a sum goes with the sum */
      const sum = flat(p) && p.h < 0.85 * H && pieces.find((q) => q.line && q.s.trim() in BIG && over(p, q) > -0.1 * H && ((p.y > q.y - 0.95 * H && p.y < q.y + 0.1 * H) || (p.y > q.y + 1.6 * H && p.y < q.y + 2.7 * H))); // prettier-ignore
      if (sum) {
        put(p, sum.line);
        continue;
      }
      /* the power of a tall bracket is as high as the bracket */
      const host = flat(p) && p.h < 0.85 * H && lines.every((l) => Math.abs(l.y - p.y) > 0.3 * H) && pieces.find((q) => tall(q) && /[)\]}⌋⌉]$/.test(q.s.trim()) && Math.abs(p.x - q.r) < 0.3 * H && p.y > q.y - 0.4 * H && p.y < q.y + 0.8 * H); // prettier-ignore
      if (host) {
        const by = host.y + 0.6 * H;
        put(p, [...lines].sort((a, b) => Math.abs(a.y - by) - Math.abs(b.y - by))[0]);
        continue;
      }
      const far = (l) => Math.abs(l.y - y) + (l.own && p.h > 0.85 * H ? 9 * H : 0);
      put(p, [...lines].sort((a, b) => far(a) - far(b))[0]);
    }

    /* one line, or one part of an equation, as a list of nodes: { t: LaTeX or word, math, x, r, end } */
    function layout(list, base, size) {
      const nodes = [],
        left = new Set(list),
        take = (l) => l.forEach((p) => left.delete(p));
      /* fraction bars and roots first, from the widest */
      for (const b of bars.filter((b) => Math.abs(b.y - base) < 2.2 * size).sort((a, c) => c.r - c.x - (a.r - a.x))) {
        const inside = [...left].filter((p) => mid(p) > b.x - 0.1 * size && mid(p) < b.r + 0.1 * size && p.r - p.x < b.r - b.x + size);
        const up = inside.filter((p) => middle(p) < b.y),
          down = inside.filter((p) => middle(p) > b.y);
        const root = [...left].find(
          (p) => p.s.trim().endsWith('√') && Math.abs(p.r - b.x) < 0.35 * size && Math.abs(p.y - b.y) < 2.5 * size,
        );
        if (root && down.length) {
          const index = [...left].filter(
            (p) => p.h < 0.75 * size && !down.includes(p) && mid(p) > root.x - 0.7 * size && mid(p) < root.r && p.y < base,
          );
          take([root, ...down, ...index]);
          if (root.s.trim() !== '√') left.add({ ...root, s: root.s.replace(/√\s*$/, ''), r: root.x + (root.r - root.x) * 0.5 });
          nodes.push({ t: `\\sqrt${index.length ? `[${inner(index, size)}]` : ''}{${inner(down, size)}}`, math: 2, x: root.x, r: b.r });
        } else if (up.length && down.length && Math.abs(b.y - (base - 0.25 * size)) < 0.3 * size) {
          take([...up, ...down]);
          nodes.push({ t: `\\frac{${inner(up, size)}}{${inner(down, size)}}`, math: 2, x: b.x, r: b.r, y: base, high: true });
        }
      }
      /* sums, products and integrals, with what is written above and below them */
      for (const op of [...left].filter((p) => p.s.trim() in BIG)) {
        if (!left.has(op)) continue;
        take([op]);
        const c = mid(op),
          span = (l) => {
            const seed = l.filter((p) => over(p, op) > -0.1 * size).sort((p, q) => q.h - p.h);
            for (let more = true; more && seed.length;) {
              const b = box(seed),
                q = l.find(
                  (p) =>
                    !seed.includes(p) &&
                    Math.abs(p.y - seed[0].y) < (p.h < 0.85 * seed[0].h ? 0.45 : 0.2) * size &&
                    (Math.abs(p.x - b.r) < 0.3 * size || Math.abs(p.r - b.x) < 0.3 * size),
                );
              if (q) seed.push(q);
              else more = false;
            }
            return seed;
          };
        const small = [...left].filter((p) => p.h < 0.85 * size && flat(p)),
          low = span(small.filter((p) => p.y > base + 0.55 * size)),
          high = span(small.filter((p) => p.y < base - 0.75 * size));
        const limits = low.length || high.length;
        take([...low, ...high]);
        nodes.push({
          t: `\\${BIG[op.s.trim()]}${limits && !/[∫∮]/.test(op.s) ? '\\limits' : ''}${low.length ? `_{${inner(low, size)}}` : ''}${high.length ? `^{${inner(high, size)}}` : ''} `,
          math: 2,
          x: Math.min(op.x, c),
          r: op.r,
          high: limits,
          wide: limits,
        });
      }
      /* two rows between tall brackets with no bar: a binomial coefficient */
      const brackets = [...left].filter((p) => tall(p));
      const singles = brackets.flatMap((p) => {
        const chars = [...p.s.trim()];
        if (chars.length < 2) return [p];
        take([p]);
        return chars.map((s, i) => {
          const q = { ...p, s, x: p.x + ((p.r - p.x) * i) / chars.length, r: p.x + ((p.r - p.x) * (i + 1)) / chars.length };
          left.add(q);
          return q;
        });
      });
      for (const a of singles.filter((p) => p.s.trim() === '(')) {
        const z = singles.filter((p) => p.s.trim() === ')' && p.x >= a.r - 1).sort((p, q) => p.x - q.x)[0];
        if (!z) continue;
        const between = [...left].filter((p) => p !== a && p !== z && mid(p) > a.x && mid(p) < z.r),
          axis = base - 0.25 * size,
          up = between.filter((p) => middle(p) < axis),
          down = between.filter((p) => middle(p) > axis);
        if (!up.length || !down.length || nodes.some((n) => n.x > a.x && n.r < z.r) || over(box(up), box(down)) <= 0) continue;
        if (Math.min(...down.map((p) => p.y)) - Math.max(...up.map((p) => p.y)) < 0.5 * size) continue;
        take([a, z, ...between]);
        nodes.push({ t: `\\binom{${inner(up, size)}}{${inner(down, size)}}`, math: 2, x: a.x, r: z.r });
      }
      /* the rest, letter by letter along the line, with what is raised or lowered */
      const scripts = [];
      for (const p of left) {
        const small = p.h < 0.86 * size,
          off = p.y - base;
        if (flat(p) && small && Math.abs(off) > 0.08 * size) scripts.push({ ...p, up: off < 0 });
        else if (flat(p) && Math.abs(off) > 0.42 * size) ((unsure = true), scripts.push({ ...p, up: off < 0 }));
        else if (tall(p))
          nodes.push({ t: /^[([{⟨⌊⌈]/.test(p.s.trim()) ? `\\big${letter(p.s.trim(), p.font) || p.s}` : /[)\]}⟩⌋⌉|]/.test(p.s) ? `\\big${letter(p.s.trim(), p.font) || p.s}` : letter(p.s.trim(), p.font) || '', math: 2, x: p.x, r: p.r, d: p.s.trim() }); // prettier-ignore
        else nodes.push(...words(p));
      }
      nodes.sort((a, b) => a.x - b.x || a.r - b.r);
      /* neighbours at the same height are one exponent or index */
      scripts.sort((a, b) => a.x - b.x);
      const groups = [];
      for (const p of scripts) {
        const g = groups.find(
          (q) =>
            q.up === p.up &&
            Math.abs(p.y - q.l[0].y) < 0.45 * size &&
            p.x - q.r < 0.35 * size &&
            !nodes.some((n) => n.x > q.r - 0.1 * size && n.r < p.x + 0.1 * size && n.r > q.r),
        );
        if (g) (g.l.push(p), (g.r = Math.max(g.r, p.r)));
        else groups.push({ up: p.up, l: [p], x: p.x, r: p.r });
      }
      for (const g of groups) {
        const host = nodes
          .filter((n) => !n.space && n.r <= g.x + 0.45 * size && g.x - n.r < 0.6 * size)
          .sort((a, b) => b.r - a.r || nodes.indexOf(b) - nodes.indexOf(a))[0];
        const t = g.l.every((p) => /^[′']+$/.test(p.s.trim())) ? "'".repeat(g.l.map((p) => p.s.trim()).join('').length) : inner(g.l, size); // prettier-ignore
        if (!host) {
          nodes.push({ t: '{}', [g.up ? 'sup' : 'sub']: t, math: 2, x: g.x, r: g.r });
          if (++lost > 2) unsure = true;
          continue;
        }
        host.math ||= 1;
        if (host.math === 1) host.math = 2;
        if (t.startsWith("'") && g.up) host.prime = t;
        else if (g.up) host.sup = (host.sup || '') + t;
        else host.sub = (host.sub || '') + t;
        host.end = Math.max(host.end || host.r, g.r);
      }
      nodes.sort((a, b) => a.x - b.x || a.r - b.r);
      /* tall brackets in pairs grow with what is between them */
      const waiting = [];
      for (const n of nodes)
        if ('([{⟨⌊⌈'.includes(n.d || ' ')) waiting.push(n);
        else if (')]}⟩⌋⌉'.includes(n.d || ' ') && waiting.length) {
          const a = waiting.pop();
          a.t = a.t.replace('\\big', '\\left');
          n.t = n.t.replace('\\big', '\\right');
        }
      return joined(nodes, size);
    }
    /* signs made of two letters printed over each other: a slash through a sign, and accents */
    function joined(nodes, size) {
      const out = [];
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i],
          c = n.raw || '';
        if (STRUCK.test(c)) {
          const to = nodes.slice(i + 1).find((o) => !o.space);
          if (n.r - n.x < 0.1 * size && to && to.x - n.x < 0.5 * size) {
            to.t = to.raw === '=' ? '\\ne ' : to.t === '\\in ' ? '\\notin ' : '\\not' + to.t;
            to.raw = '≠';
            to.math = 2;
          } else unsure = true;
          continue;
        }
        const accent = ACCENTS[c];
        if (accent) {
          const to = nodes
            .filter((o) => o !== n && !o.space && /^(\p{L}|\d)$/u.test(o.raw || o.t) && Math.abs(mid(o) - mid(n)) < 0.45 * size)
            .sort((p, q) => Math.abs(mid(p) - mid(n)) - Math.abs(mid(q) - mid(n)))[0];
          if (to) {
            to.t = `\\${accent}{${to.t}}`;
            to.word = false;
            to.math = 2;
            continue;
          }
        }
        out.push(n);
      }
      return out;
    }
    const middle = (p) => (tall(p) ? p.y + 0.6 * H : p.y - 0.25 * p.h);
    const whole = (n) => (n.math || n.sup || n.sub ? (n.word && n.t.length > 1 ? (WORDS.includes(n.t) ? `\\${n.t} ` : `\\text{${n.t}}`) : n.t) : n.t) + (n.prime || '') + (n.sub ? `_{${n.sub}}` : '') + (n.sup ? `^{${n.sup}}` : ''); // prettier-ignore
    /* a part of an equation, which is all mathematics */
    function inner(list, size) {
      const h = Math.max(...list.filter(flat).map((p) => p.h), 0) || size;
      const main = list.filter((p) => flat(p) && p.h > 0.86 * h),
        mass = new Map();
      for (const p of main) {
        const k = [...mass.keys()].find((y) => Math.abs(y - p.y) < 0.2 * h) ?? p.y;
        mass.set(k, (mass.get(k) || 0) + p.r - p.x);
      }
      /* a fraction that is all there is, or a fraction in a line of small letters */
      const all = box(list),
        line = bars.filter((b) => b.x > all.x - 0.3 * h && b.r < all.r + 0.3 * h && list.some((p) => middle(p) < b.y && over(p, b) > 0) && list.some((p) => middle(p) > b.y && over(p, b) > 0 && p.s.trim() !== '√')).sort((a, b) => b.r - b.x - (a.r - a.x))[0]; // prettier-ignore
      const beside = line && main.filter((p) => over(p, line) <= 0).sort((a, b) => b.r - b.x - (a.r - a.x))[0];
      const base = line ? (beside?.y ?? line.y + 0.25 * h) : ([...mass].sort((a, b) => b[1] - a[1])[0]?.[0] ?? list[0].y);
      /* two rows between tall brackets sit above and below the line */
      const ys = [...mass.keys()],
        between = (b) => b.y > Math.min(...ys) && b.y < Math.max(...ys) && list.some((p) => over(p, b) > 0),
        pair = ys.length === 2 && list.some((p) => tall(p) && p.s.includes('(')) && !bars.some(between);
      return layout(list, pair ? (ys[0] + ys[1]) / 2 : base, h).map((n) => { n.math = 2; return whole(n); }).join('').replace(/\s+/g, ' ').trim(); // prettier-ignore
    }
    /* a piece of text as words, numbers and signs. Where each one starts is worked out from its share of the width */
    function words(p) {
      const out = [],
        k = (p.r - p.x) / p.s.length,
        math = kind(p) !== 'words',
        parts = p.s.matchAll(math ? /\s+|\d+|[^]/gu : /\s+|\d+(?:[.,]\d+)*|[\p{L}\p{M}’'‘“”-]+(?:\.(?=[\p{L}]))?|[^]/gu);
      for (const m of parts) {
        const s = m[0],
          at = { x: p.x + m.index * k, r: p.x + (m.index + s.length) * k };
        if (!s.trim()) {
          out.push({ ...at, t: ' ', space: true, math: math ? 1 : 0 });
          continue;
        }
        const word = !math && /\p{L}{2,}/u.test(s);
        const single = !math && /^\p{L}$/u.test(s);
        const signs = [...s].map((c) => letter(c, p.font, !math)).join('');
        if (!STRUCK.test(s) && [...s].some((c) => letter(c, p.font) === null && !(c in ACCENTS))) unsure ||= math;
        out.push(
          word || single || (!math && /[’'‘“”]/.test(s))
            ? { ...at, t: s, word: true, math: 0 }
            : { ...at, t: signs.replaceAll('null', '') || s, raw: s, math: math || [...s].some(isMath) ? 2 : 1 },
        );
      }
      return out;
    }

    /* mathematics is found around the letters and signs that can only be mathematics. Numbers, brackets and plus signs next to them join in */
    function sentence(line) {
      const N = layout(line.all, line.y, H).filter((n) => n.t);
      /* gaps between pieces are spaces */
      const list = [];
      for (const n of N) {
        const last = list.at(-1);
        const gap = last && n.x - (last.end || last.r);
        if (gap > 0.16 * H && !last.space && !n.space) list.push({ t: ' ', space: true, math: 1 });
        if (gap > 1.4 * H && n.math && last.math && !n.wide && !last.wide && list.at(-1).space) list.at(-1).t = '\\quad ';
        if (n.space && last?.space) continue;
        list.push(n);
      }
      const sure = (n) => n.math === 2,
        could = (n) => n.math === 1 || n.space || (n.word && WORDS.includes(n.t));
      let text = '',
        high = false;
      for (let i = 0; i < list.length;) {
        /* a stretch that could be mathematics */
        let j = i;
        while (j < list.length && (sure(list[j]) || could(list[j]))) j++;
        let a = i,
          z = j;
        if (j > i && list.slice(i, j).some(sure)) {
          const raw = (n) => n.d || n.raw || n.t || '';
          const trim = () => {
            const was = [a, z];
            while (a < z && (list[a].space || (!sure(list[a]) && (a ? /^[.,;:)\]!?*/+=-]$/ : /^[.,;:)\]!?]$/).test(raw(list[a]))))) a++;
            while (z > a && (list[z - 1].space || (!list[z - 1].sup && !list[z - 1].sub && /^[.,;:?([-]$/.test(raw(list[z - 1]))))) z--;
            /* brackets that open or close in the words around it belong to the words */
            const deep = [];
            let stray = -1;
            for (let k = a; k < z; k++) {
              const c = raw(list[k]);
              if (c.length !== 1) continue;
              if ('([{'.includes(c)) deep.push(k);
              else if (')]}'.includes(c)) {
                if (deep.length) deep.pop();
                else if (stray < 0) stray = k;
              }
            }
            if (stray === z - 1 && stray >= 0) z--;
            else if (stray === a) a++;
            if (deep.length && deep[0] === a && a < z) a++;
            return a !== was[0] || z !== was[1];
          };
          while (trim());
          /* a number that only stands before the mathematics, such as the 28 of an exercise, stays a word */
          const first = list.slice(a, z).findIndex(sure);
          if (first > 0 && /^\d+$/.test(raw(list[a])) && list[a + 1]?.space && !/^[+=·−×<>≤≥≡∈]$/.test(raw(list[a + 2] || {}))) a += 2;
          text += list.slice(i, a).map(plain).join('');
          const body = list.slice(a, z);
          if (body.length) {
            high ||= body.some((n) => n.high);
            for (const n of body) if (!n.space) n.math = 2;
            const count = (side) => body.filter((n) => n.t.startsWith(side)).length;
            if (count('\\left') !== count('\\right')) for (const n of body) n.t = n.t.replace(/^\\(left|right)(?![a-z])/, '\\big');
            text += `$${body.some((n) => n.high) ? '\\displaystyle ' : ''}${body.map(whole).join('').replace(/\s+/g, ' ').replace(/(\\cdot ){3}/g, '\\cdots ').replace(/\.\s?\.\s?\./g, '\\ldots ').trim()}$`; // prettier-ignore
          }
          text += list.slice(z, j).map(plain).join('');
        } else text += list.slice(i, j).map(plain).join('');
        if (j < list.length && j === i) text += plain(list[j++]);
        i = j;
      }
      text = text.replace(/[ \t]+/g, ' ').trim();
      const words = parts(text).filter((_, i) => !(i % 2)).join(''); // prettier-ignore
      const start = Math.min(...line.all.map((p) => p.x));
      return { text, alone: has(text) && (words.match(/\p{L}/gu) || []).length < 4 && (high || start > margin + 1.2 * H) };
    }
    const plain = (n) =>
      (n.space || STRUCK.test(n.raw) ? ' ' : (n.raw || n.t).replace(/\\(?=[{}%#&_])/g, '').replace(/\$/g, '\\$')) + (n.prime || '');

    const margin = Math.min(...pieces.map((p) => p.x));
    let out = '',
      alone = false;
    for (const l of lines) {
      if (!l.all.length) continue;
      const s = sentence(l);
      if (!s.text) continue;
      /* an equation on a line of its own keeps its line */
      if (out && (s.alone || alone) && s.text.length > 4) out += '\n' + s.text;
      else if (/[a-z]-$/.test(out) && /^[a-z]/.test(s.text)) out = out.slice(0, -1) + s.text;
      else if (/\$-$/.test(out)) out += s.text;
      else out += (out ? ' ' : '') + s.text;
      alone = s.alone;
    }
    /* what cannot be drawn is shown as it was */
    if (!valid(out)) {
      unsure = true;
      out = parts(out)
        .map((t, i) => (i % 2 && !valid(t) ? bare(t).replace(/\$/g, '\\$') : t))
        .join('');
    }
    return { text: out, unsure };
  }

  /* text with $...$ as a page shows it. bad: what to do with LaTeX that cannot be drawn */
  const parts = (s) => String(s).split(/((?<!\\)\$(?!\s)(?:\\.|[^$\\])+(?<!\s)\$(?!\d))/);
  const has = (s) => parts(s).length > 1;
  function html(s, esc) {
    return parts(s)
      .map((t, i) => {
        if (!(i % 2)) return esc(t.replace(/\\\$/g, '$')).replace(/\n+/g, '<br>');
        try {
          return katex.renderToString(t.slice(1, -1), { throwOnError: false, trust: false });
        } catch {
          return esc(t);
        }
      })
      .join('');
  }
  /* shortened to about k letters, without cutting an equation in two */
  function cut(s, k) {
    let left = k,
      out = '';
    for (const [i, t] of parts(s.replace(/\s+/g, ' ')).entries()) {
      const size = i % 2 ? t.replace(/\\[a-z]+|[${}^_\s]/gi, 'x').replace(/x+/g, 'x').length : t.length;
      if (size <= left || (i % 2 && !out && size < k * 2)) ((out += t), (left -= size));
      else return (i % 2 ? out.trimEnd() : out + t.slice(0, Math.max(0, left)).replace(/\s+\S*$/, '')) + '…';
      if (left < 0) left = 0;
    }
    return out;
  }
  /* for places that can only hold letters, such as a tooltip */
  const bare = (s) =>
    parts(s)
      .map((t, i) =>
        i % 2
          ? t
              .slice(1, -1)
              .replace(/\\d?t?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
              .replace(/\\(?:displaystyle|limits|left|right|big|text|mathbb|mathcal)\b\s?/g, '')
              .replace(/\\([a-zA-Z]+) ?/g, (_, n) => SHOWN[n] ?? n)
              .replace(/[{}\\]/g, '')
          : t.replace(/\\\$/g, '$'),
      )
      .join('');
  const SHOWN = Object.fromEntries(
    [...Object.entries(NAMES), ...Object.entries(BIG).map(([c, n]) => [c, '\\' + n])].map(([c, n]) => [n.replace(/[\\ ]/g, ''), c]),
  );
  /* whether every equation in it can be drawn */
  const valid = (s) =>
    parts(s).every((t, i) => {
      if (!(i % 2)) return true;
      try {
        katex.renderToString(t.slice(1, -1), { throwOnError: true, strict: false });
        return true;
      } catch {
        return false;
      }
    });
  return { read, html, has, cut, bare, valid };
})();
