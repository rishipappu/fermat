/* Tells math from words in what is being typed, and turns plain typing such as "n >= 2" or "1/2" into LaTeX. */
const Auto = (() => {
  const FN = new Set(
    'sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh log ln exp lim max min sup inf gcd det dim ker deg'.split(' '),
  );
  const NAMES = Object.fromEntries(
    'alpha beta gamma delta epsilon theta lambda mu pi rho sigma tau phi psi omega'
      .split(' ')
      .map((n) => [n, '\\' + n])
      .concat([['infinity', '\\infty']]),
  );
  const OPS = {
    '=': '=',
    '<': '<',
    '>': '>',
    '<=': '\\le',
    '>=': '\\ge',
    '=<': '\\le',
    '!=': '\\ne',
    '+': '+',
    '-': '-',
    '–': '-',
    '−': '-',
    '*': '\\cdot',
    '/': '/',
    '+-': '\\pm',
    '->': '\\to',
    '-->': '\\to',
    '=>': '\\Rightarrow',
    '==>': '\\Rightarrow',
    '<=>': '\\iff',
    '~': '\\sim',
    '≤': '\\le',
    '≥': '\\ge',
    '≠': '\\ne',
    '≈': '\\approx',
    '±': '\\pm',
    '×': '\\times',
    '·': '\\cdot',
    '→': '\\to',
    '⇒': '\\Rightarrow',
    '∈': '\\in',
    '∉': '\\notin',
    '⊆': '\\subseteq',
    '⊂': '\\subset',
    '∪': '\\cup',
    '∩': '\\cap',
    '≡': '\\equiv',
    mod: '\\bmod',
  };
  const OPCMD =
    /^\\(in|notin|le|leq|ge|geq|lt|gt|ne|neq|equiv|approx|sim|cong|to|rightarrow|Rightarrow|implies|iff|mapsto|cup|cap|setminus|subset|subseteq|supset|supseteq|cdot|times|div|pm|mp|mid|nmid|land|lor|wedge|vee|circ|oplus|otimes|bmod|mod|perp|parallel|leftrightarrow|Leftrightarrow|colon)$/;
  const TEXTCMD = /^\\(textbf|textit|emph|section|subsection|begin|end|item|label|ref|cite|noindent|par|qed|blacksquare)\b/;
  const SIGN = '=<>+*/≤≥≠≈±×·→⇒∈∉⊆⊂∪∩≡^_|∞√∑';
  const LEGAL = /^[A-Za-zα-ωΑ-Ω0-9\\{}()[\]^_+\-−*/=<>≤≥≠≈±×·→⇒∈∉⊆⊂∪∩≡.,|'!&:;∞√∑~%]+$/;

  /* op: joins two sides. fn: needs something after it. num and weak only count beside an operator. var and math count alone */
  function kind(w) {
    if (w in OPS || OPCMD.test(w)) return 'op';
    if (FN.has(w)) return 'fn';
    if (TEXTCMD.test(w) || !LEGAL.test(w)) return 'text';
    if (/^\d+([.,]\d+)*$/.test(w)) return 'num';
    if (/^[aAI]$/.test(w)) return 'weak';
    if (/^[A-Za-zα-ωΑ-Ω]'*!?$/.test(w)) return 'var';
    if (w in NAMES) return 'weak';
    if (/^\\(sum|prod|int|lim|bigcup|bigcap)(?![A-Za-z])/.test(w)) return 'fn';
    /* part labels such as (a), 1st, 2nd, and possessives are words */
    if (/^\(?[A-Za-z]\)$|^\([A-Za-z]$|^\(?\d+\)$|^\d+(st|nd|rd|th)$|^[A-Za-z]'s$|^\d+-\d+$|^[A-Za-z]\.[A-Za-z]/.test(w)) return 'text';
    const bare = w.replace(/\\[A-Za-z]+/g, ' '),
      runs = bare.match(/[A-Za-z]+/g) || [],
      strong = /\\[A-Za-z]/.test(w) || [...w].some((c) => SIGN.includes(c));
    if (!runs.length && !strong) return /^[\d().,!-]+$/.test(w) && /\d/.test(w) && /[-!]/.test(w) ? 'math' : 'text';
    if (runs.some((r) => !(FN.has(r) || r in NAMES || r === 'sqrt') && isWord(r))) return 'text';
    if (runs.some((r) => r.length > 1 && !FN.has(r) && !(r in NAMES) && r !== 'sqrt') && !/['’]|^[A-Z][a-z]+$/.test(w)) return 'math';
    /* 2n, T(n), n-1, x_1, n!, |x| */
    if (strong || /\d[A-Za-z]|[A-Za-z]\(|\)[A-Za-z(]|[A-Za-z0-9)]-[A-Za-z0-9(]|^-[A-Za-z0-9]|[A-Za-z0-9)]!/.test(w)) return 'math';
    return 'text';
  }
  /* short words. Any other run of two or three letters, such as dx or ab, is a product of letters */
  const SHORT = new Set(
    'ad ah ai al am an as at be by do ex go ha he hi id if in is it ma me my no of oh ok on or ox pi so to up us vs we add age ago aid aim air all and any apt are arm art ask ate bad bag ban bar bat bed bet big bin bit bob box boy bug bus but buy bye can cap car cat chi col cop cow cry cup cut day deg did die dig dim dog dot dry due ear eat egg ego end era eta etc eve eye fan far fat few fig fit fix fly for fox fun gap gas get god got gun guy had has hat her hey hid him his hit hot how hub ice ill ink inn ion its jar job joy key kid kit lab lap law lay led leg let lid lie lip lot low mad man map mat may men met mix mod mom mud net new nil non nor not now nut odd off oil old one opt our out own pad pan pay pen per pet phi pie pin pit pop pot psi put ran rat raw ray red rho rid rim rip rob rod rot row rub run sad sat saw say sea see set she sin sir sit six sky son sub sum sun tag tau tax tea ten the tie tin tip toe ton too top toy try two use van via war was way web wet who why win wit wom won yes yet you zip lhs rhs qed iff wrt wlog iid pdf csv www com org faq usa isn hasn don won ll re ve st nd rd th'.split(
      ' ',
    ),
  );
  const isWord = (r) =>
    r.length > 3
      ? /[aeiouy]/i.test(r) || r === r.toUpperCase()
      : r.length > 1 && (SHORT.has(r.toLowerCase()) || (r === r.toUpperCase() && r.length === 3));
  const depth = (s) => {
    let d = 0;
    for (const c of s.replace(/\\[{}]/g, '')) d += '({['.includes(c) ? 1 : ')}]'.includes(c) ? -1 : 0;
    return d;
  };
  const braces = (s) => {
    let d = 0;
    for (const c of s) d += c === '{' ? 1 : c === '}' ? -1 : 0;
    return d;
  };

  /* the math at the end of a line. atom: a formula stands just before the text. Gives where it starts, or null */
  function tail(text, atom) {
    /* the article a is never followed by these words or by a comma, so there it is a letter */
    const art = /(?:^|\s)([aA])((?:[,;:]|\s+(?:and|or|is|are|be|divides|does|has|equals|must|cannot|such))[,;:]?)$/.exec(text);
    if (art) return { at: text.length - art[1].length - art[2].length, joins: false, raw: art[1], end: art[2], tex: art[1] };
    const end = /[,.;:?]*$/.exec(text)[0],
      body = text.slice(0, text.length - end.length);
    const words = [...body.matchAll(/\S+/g)].map((m) => ({ s: m[0], at: m.index }));
    if (!words.length) return null;
    /* groups: words joined while a bracket is open, as in f(x, y) */
    const parts = [];
    for (let i = words.length - 1; i >= 0; i--) {
      let from = i,
        d = depth(words[i].s),
        b = braces(words[i].s);
      if (d > 0) return parts.length ? finish(parts) : null;
      while (d < 0 && from > 0) {
        from--;
        d += depth(words[from].s);
        b += braces(words[from].s);
        if (d < 0 && b >= 0 && words[from].s.split(/[(),[\]]+/).some((x) => x && x !== 'sqrt' && kind(x) === 'text')) break;
      }
      const s = body.slice(words[from].at, words[i].at + words[i].s.length),
        clause = i < words.length - 1 && /[,.;:?]$/.test(s) && from === i;
      if (d !== 0 || clause) break;
      let k = kind(s);
      if (from < i) k = /\\[A-Za-z]+\s*\{/.test(s) ? 'math' : kind(s.replace(/\s+/g, '')) === 'text' ? 'text' : 'math';
      if (k === 'text') break;
      parts.unshift({ s, k, at: words[from].at });
      i = from;
    }
    return finish(parts);

    function finish(p) {
      p = [...p];
      if (atom && p.length && !body.slice(0, p[0].at).trim()) p.unshift({ s: '', k: 'math', atom: true });
      if (!p.length || ['op', 'fn'].includes(p.at(-1).k)) return null;
      /* two sides with nothing between them do not belong together */
      let from = p.length - 1;
      while (from > 0 && (p[from].k === 'op' || p[from].k === 'fn' || p[from - 1].k === 'op' || p[from - 1].k === 'fn')) from--;
      p = p.slice(from);
      while (p.length && p[0].k === 'op' && !(p[0].s === '-' && p.length > 1 && from === 0 && !atom && p[0].at === 0)) p.shift();
      if (p.length === 1 && (p[0].atom || !['math', 'var'].includes(p[0].k))) return null;
      if (!p.length) return null;
      const first = p.find((x) => !x.atom),
        raw = body.slice(first.at);
      return { at: first.at, joins: !!p[0].atom, raw, end, tex: latex(raw) };
    }
  }

  /* plain typing to LaTeX */
  function latex(src) {
    let s = src,
      i = 0;
    const lex = () => {
      const out = [];
      while (i < s.length) {
        const c = s[i],
          rest = s.slice(i);
        if (/\s/.test(c)) {
          i++;
          continue;
        }
        if (')]}'.includes(c)) return out;
        let m;
        if (c === '{') {
          i++;
          const a = join(lex());
          i++;
          out.push({ t: 'atom', v: `{${a}}`, in: a });
          continue;
        }
        if (c === '(' || c === '[') {
          i++;
          const a = join(lex()),
            e = s[i] || (c === '(' ? ')' : ']');
          i++;
          out.push({ t: 'atom', v: `${c}${a}${e}`, in: c === '(' ? a : null });
          continue;
        }
        if ((m = /^\\[{}|,;:! ]/.exec(rest))) {
          i += 2;
          out.push({ t: 'raw', v: m[0] });
          continue;
        }
        if ((m = /^\\(text|mathrm|operatorname|mathbb|mathcal|mathbf)\s*\{[^}]*\}/.exec(rest))) {
          i += m[0].length;
          out.push({ t: 'atom', v: m[0] });
          continue;
        }
        if ((m = /^\\[A-Za-z]+/.exec(rest))) {
          i += m[0].length;
          let v = m[0],
            a;
          while (
            (a = /^\s*(\{|\[)/.exec(s.slice(i))) &&
            /^\\([dt]?frac|[dt]?binom|sqrt|vec|hat|bar|tilde|overline|underline|d?dot|mathbb)$/.test(m[0])
          ) {
            i += a[0].length;
            const close = a[1] === '{' ? '}' : ']',
              inner = join(lex());
            i++;
            v += a[1] + inner + close;
          }
          out.push({ t: OPCMD.test(m[0]) || /^\\(left|right|sum|prod|int|lim)$/.test(m[0]) || FN.has(m[0].slice(1)) ? 'raw' : 'atom', v });
          continue;
        }
        if ((m = /^(<=>|==>|-->|<=|>=|=<|!=|\+-|->|=>|\.\.\.)/.exec(rest))) {
          i += m[0].length;
          out.push({ t: 'raw', v: m[0] === '...' ? '\\dots' : OPS[m[0]] });
          continue;
        }
        if (c === '/' || c === '^' || c === '_') {
          i++;
          out.push({ t: c });
          continue;
        }
        if ((m = /^\d+(\.\d+)?/.exec(rest))) {
          i += m[0].length;
          out.push({ t: 'atom', v: m[0] });
          continue;
        }
        if ((m = /^[A-Za-z]+/.exec(rest))) {
          const w = m[0];
          i += w.length;
          if (w === 'sqrt') {
            const x = /^\s*\(/.exec(s.slice(i));
            if (x) {
              i += x[0].length;
              const a = join(lex());
              i++;
              out.push({ t: 'atom', v: `\\sqrt{${a}}` });
              continue;
            }
          }
          if (FN.has(w)) out.push({ t: 'raw', v: '\\' + w });
          else if (w === 'mod') out.push({ t: 'raw', v: '\\bmod' });
          else if (w in NAMES) out.push({ t: 'atom', v: NAMES[w] });
          else for (const l of w) out.push({ t: 'atom', v: l });
          continue;
        }
        i++;
        if (c === '∞') out.push({ t: 'atom', v: '\\infty' });
        else if (c === "'" || c === '!') {
          const p = out.at(-1);
          p?.t === 'atom' ? ((p.v += c), (p.in = null)) : out.push({ t: 'raw', v: c });
        } else out.push({ t: 'raw', v: OPS[c] ?? c });
      }
      return out;
    };
    const strip = (a) => a.in ?? a.v;
    function join(l) {
      /* powers and indexes first, then fractions */
      const a = [];
      for (let k = 0; k < l.length; k++) {
        const x = l[k];
        if ((x.t === '^' || x.t === '_') && l[k + 1]) {
          let n = l[++k],
            sign = '';
          if (n.t === 'raw' && n.v === '-' && l[k + 1]) ((sign = '-'), (n = l[++k]));
          const v = sign + strip(n),
            base = a.at(-1),
            part = v.length === 1 ? x.t + v : `${x.t}{${v}}`;
          if (base) ((base.v += part), (base.in = null), base.t === 'raw' && (base.pow = true));
          else a.push({ t: 'atom', v: part });
        } else a.push({ ...x });
      }
      for (let k = 0; k < a.length - 1; k++)
        if (a[k].t === 'raw' && FN.has(a[k].v.replace(/^\\|[\^_].*$/g, '')) && a[k + 1].t === 'atom' && a[k + 1].in)
          a.splice(k, 2, { t: 'atom', v: a[k].v + a[k + 1].v });
      for (let k = 1; k < a.length - 1; k++)
        if (a[k].t === '/' && a[k - 1].t === 'atom' && a[k + 1].t === 'atom') {
          /* 2n/3 has both 2 and n above the line, T(n)/n has T(n) */
          let from = k - 1;
          while (from > 0 && a[from - 1].t === 'atom') from--;
          const top = a.slice(from, k),
            up = top.length === 1 ? strip(top[0]) : glue(top);
          a.splice(from, k + 2 - from, { t: 'atom', v: `\\frac{${up}}{${strip(a[k + 1])}}` });
          k = from;
        }
      return glue(a);
    }
    const glue = (a) =>
      a
        .map((x) => x.v ?? x.t)
        .reduce(
          (o, v) =>
            o +
            (/\\[A-Za-z]+$/.test(o) && /^[A-Za-z]/.test(v)
              ? ' '
              : /^\\(le|ge|ne|to|in|cdot|pm|times|Rightarrow|iff|bmod|cup|cap|equiv|subseteq|subset|approx|sim|notin)$|^[=<>+]$/.test(v) &&
                  o
                ? ' '
                : /(\\(le|ge|ne|to|in|cdot|pm|times|Rightarrow|iff|bmod|cup|cap|equiv|subseteq|subset|approx|sim|notin)|[=<>+])$/.test(o)
                  ? ' '
                  : '') +
            v,
          '',
        );
    let out = '';
    while (i < s.length) {
      out += (out ? '' : '') + join(lex());
      if (i < s.length) out += s[i++];
    }
    return out;
  }
  /* the same for a whole line of text, as $formulas$ */
  function line(text) {
    let out = '',
      buf = '',
      src = null;
    for (const w of text.split(/(?<=\s)(?=\S)/)) {
      buf += w;
      const t = buf.trimEnd(),
        sp = buf.slice(t.length),
        r = tail(t, src !== null);
      if (!r) continue;
      const next = r.joins ? `${src} ${r.raw}` : r.raw;
      try {
        katex.renderToString(latex(next), { throwOnError: true });
      } catch {
        continue;
      }
      if (!r.joins) out += (src === null ? '' : `$${latex(src)}$`) + buf.slice(0, r.at);
      src = next;
      buf = r.end + sp;
    }
    return out + (src === null ? '' : `$${latex(src)}$`) + buf;
  }
  return { tail, latex, kind, line };
})();
