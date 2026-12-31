/* A LaTeX file as a web page: enough of LaTeX for homework and proofs. Each block remembers its line in the file, and anything that can't be shown is listed with its line. */
const TexDoc = (() => {
  const THM = {
    theorem: 'Theorem',
    lemma: 'Lemma',
    claim: 'Claim',
    proposition: 'Proposition',
    corollary: 'Corollary',
    conjecture: 'Conjecture',
    definition: 'Definition',
    example: 'Example',
    remark: 'Remark',
    problem: 'Problem',
    exercise: 'Exercise',
    solution: 'Solution',
    fact: 'Fact',
    observation: 'Observation',
    note: 'Note',
  };
  const UPRIGHT = /^(definition|example|remark|problem|exercise|solution|note)$/;
  const WRAP = {
    textbf: 'b',
    textit: 'i',
    emph: 'em',
    textsl: 'i',
    underline: 'u',
    texttt: 'code',
    textsc: 'small',
    textrm: 'span',
    textsf: 'span',
    textup: 'span',
    textnormal: 'span',
    text: 'span',
    mbox: 'span',
    textsuperscript: 'sup',
    textsubscript: 'sub',
  };
  const SWITCH = { bfseries: 'b', bf: 'b', itshape: 'i', it: 'i', em: 'em', ttfamily: 'code', tt: 'code' };
  const SIGNS = {
    '%': '%',
    '&': '&',
    '#': '#',
    _: '_',
    '{': '{',
    '}': '}',
    $: '$',
    ' ': ' ',
    ',': '\u2009',
    ';': '\u2005',
    '!': '',
    '/': '',
    '-': '\u00ad',
    '@': '',
    textbackslash: '\\',
    textasciitilde: '~',
    textasciicircum: '^',
    textless: '<',
    textgreater: '>',
    textbar: '|',
    dots: '…',
    ldots: '…',
    textellipsis: '…',
    quad: '\u2003',
    qquad: '\u2003\u2003',
    LaTeX: 'LaTeX',
    TeX: 'TeX',
    textendash: '–',
    textemdash: '—',
    S: '§',
    P: '¶',
    copyright: '©',
    pounds: '£',
    ss: 'ß',
    ae: 'æ',
    AE: 'Æ',
    oe: 'œ',
    o: 'ø',
    O: 'Ø',
    aa: 'å',
    AA: 'Å',
    l: 'ł',
    L: 'Ł',
    i: 'ı',
    slash: '/',
    textquotedblleft: '“',
    textquotedblright: '”',
    checkmark: '✓',
  };
  const ACCENT = {
    "'": '\u0301',
    '`': '\u0300',
    '^': '\u0302',
    '"': '\u0308',
    '~': '\u0303',
    '=': '\u0304',
    '.': '\u0307',
    c: '\u0327',
    v: '\u030c',
    u: '\u0306',
    H: '\u030b',
    r: '\u030a',
  };
  const SKIP =
    /^(noindent|indent|centering|raggedright|raggedleft|smallskip|medskip|bigskip|newpage|clearpage|pagebreak|nopagebreak|linebreak|hfill|vfill|small|footnotesize|scriptsize|tiny|normalsize|large|Large|LARGE|huge|Huge|normalfont|rmfamily|sffamily|mdseries|upshape|protect|relax|allowbreak|displaystyle|hline|toprule|midrule|bottomrule|frenchspacing|singlespacing|doublespacing|onehalfspacing|appendix|tableofcontents|leavevmode|sloppy|strut|null)$/;
  /* commands that change nothing here, by how many {...} they take */
  const EAT = {
    usepackage: 1,
    documentclass: 1,
    theoremstyle: 1,
    hspace: 1,
    vspace: 1,
    setlength: 2,
    addtolength: 2,
    setcounter: 2,
    addtocounter: 2,
    geometry: 1,
    pagestyle: 1,
    thispagestyle: 1,
    numberwithin: 2,
    hypersetup: 1,
    pagenumbering: 1,
    bibliographystyle: 1,
    allowdisplaybreaks: 0,
    linespread: 1,
    enlargethispage: 1,
    phantom: 1,
    vphantom: 1,
    selectfont: 0,
    usetikzlibrary: 1,
    onehalfspacing: 0,
    date: 1,
    author: 1,
    thanks: 1,
    renewcommand: 0,
  };
  const MATHENV = /^(equation|align|gather|multline|eqnarray|alignat|flalign|displaymath|math)\*?$/,
    INNER = /^(aligned|gathered|cases|split|array|[pbvBV]?matrix|smallmatrix|alignedat|rcases)$/;
  const MATHONLY =
    /^(frac|dfrac|tfrac|sqrt|binom|sum|prod|int|lim|infty|le|ge|leq|geq|ne|neq|lt|gt|in|notin|to|mapsto|cdot|cdots|times|pm|mp|div|equiv|approx|sim|cong|subset|subseteq|supset|supseteq|cup|cap|setminus|emptyset|varnothing|forall|exists|neg|land|lor|implies|iff|Rightarrow|Leftarrow|Leftrightarrow|rightarrow|leftarrow|mathbb|mathcal|mathbf|mathrm|mathfrak|operatorname|overline|vec|hat|bar|tilde|left|right|langle|rangle|lfloor|rfloor|lceil|rceil|mid|nmid|circ|partial|nabla|log|ln|sin|cos|tan|exp|max|min|sup|inf|gcd|det|dim|ker|bmod|pmod|mod|therefore|because|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Xi|Pi|Sigma|Phi|Psi|Omega|ell|Re|Im|aleph|prime|perp|parallel|angle|triangle|oplus|otimes|wedge|vee|star|ast|bullet|dfrac|stackrel|underbrace|overbrace)$/;
  const roman = (n) =>
      [
        ['x', 10],
        ['ix', 9],
        ['v', 5],
        ['iv', 4],
        ['i', 1],
      ].reduce((s, [r, v]) => {
        while (n >= v) ((s += r), (n -= v));
        return s;
      }, ''),
    alph = (n) => String.fromCharCode(96 + ((n - 1) % 26) + 1);
  const MARK = [(n) => `${n}.`, (n) => `(${alph(n)})`, (n) => `${roman(n)}.`, (n) => `${alph(n).toUpperCase()}.`];

  /* labels: what the last pass found, so that \ref can point forward */
  function pass(src, known, opts) {
    const starts = [0],
      errors = [],
      macros = {},
      own = {},
      words = {},
      labels = {},
      count = {},
      notes = [],
      uses = new Set();
    for (let i = 0; i < src.length; i++) if (src[i] === '\n') starts.push(i + 1);
    const line = (p) => {
      let a = 0,
        b = starts.length - 1;
      while (a < b) {
        const m = (a + b + 1) >> 1;
        starts[m] <= p ? (a = m) : (b = m - 1);
      }
      return a + 1;
    };
    const bad = (p, text) => {
      const n = line(p);
      if (errors.length < 60 && !errors.some((e) => e.line === n && e.text === text)) errors.push({ line: n, text });
    };
    const at = (p) => ` data-l="${line(p)}"`;
    const step = (k) => (count[k] = (count[k] || 0) + 1);
    let meta = {},
      last = '',
      deep = 0;

    /* ---- reading ---- */
    /* the end of a comment */
    const past = (i) => {
      const n = src.indexOf('\n', i);
      return n < 0 ? src.length : n;
    };
    const blank = (i, to) => {
      while (i < to && /\s/.test(src[i])) i++;
      return i;
    };
    /* {...} or [...] from i: where its inside starts and ends */
    function group(i, to, open = '{') {
      const close = open === '{' ? '}' : ']';
      i = blank(i, to);
      if (src[i] !== open) return null;
      let d = 0;
      for (let k = i; k < to; k++) {
        const c = src[k];
        if (c === '\\') {
          k++;
          continue;
        }
        if (c === '%') {
          k = past(k);
          continue;
        }
        if (c === '{') d++;
        else if (c === '}') {
          d--;
          if (open === '{' && !d) return { a: i + 1, b: k, end: k + 1 };
        } else if (c === close && open === '[' && !d) return { a: i + 1, b: k, end: k + 1 };
      }
      return { a: i + 1, b: to, end: to, open: true };
    }
    /* an argument: a group, or the next character */
    function arg(i, to, name) {
      const g = group(i, to);
      if (g) {
        if (g.open) bad(i, tr('The { after {name} is never closed', { name: `\\${name}` }));
        return g;
      }
      const k = blank(i, to);
      if (k >= to) return (bad(i, tr('{name} needs something in {…} after it', { name: `\\${name}` })), { a: to, b: to, end: to });
      const m = /^\\([A-Za-z]+|.)/.exec(src.slice(k, k + 40)),
        n = m ? m[0].length : 1;
      return { a: k, b: k + n, end: k + n };
    }
    const str = (g) =>
      src
        .slice(g.a, g.b)
        .replace(/(^|[^\\])%.*\n?/g, '$1')
        .trim();
    /* where \begin{name} ends. Commented text and nested environments of the same name are stepped over */
    function close(name, i, to) {
      const re = /%|\\(?:begin|end)\s*\{([^{}]*)\}|\\./gs;
      let d = 1,
        m;
      re.lastIndex = i;
      while ((m = re.exec(src)) && m.index < to) {
        if (m[0] === '%') {
          if (!/^(verbatim|lstlisting)/.test(name)) re.lastIndex = past(m.index);
          continue;
        }
        if (m[1] === name) {
          d += m[0].startsWith('\\b') ? 1 : -1;
          if (!d) return { b: m.index, end: m.index + m[0].length };
        }
      }
      return null;
    }

    /* ---- math ---- */
    function label(name, value) {
      if (labels[name]) return;
      labels[name] = value;
    }
    const refs = (s) =>
      s.replace(/\\(eq)?ref\s*\{([^{}]*)\}/g, (_, e, k) => `\\text{${e ? '(' : ''}${known[k.trim()] || '??'}${e ? ')' : ''}}`);
    function tex(a, b, display, wrap = (s) => s) {
      const s = refs(src.slice(a, b).replace(/(^|[^\\])%[^\n]*/g, '$1'))
        .replace(/\n\s*\n/g, '\n')
        .replace(/\\label\s*\{([^{}]*)\}/g, '')
        .trim();
      if (!s) return '';
      try {
        return katex.renderToString(wrap(s), { displayMode: display, throwOnError: true, trust: false, macros: { ...macros } });
      } catch (e) {
        const why = String(e.message || e)
            .replace(/^KaTeX parse error: /, '')
            .replace(/ at (position \d+|end of input)[\s\S]*$/, '')
            .replace(/Undefined control sequence: (\\\S+)/, 'Unknown command $1'),
          w = /(\\[A-Za-z]+)$/.exec(why),
          p = w ? src.indexOf(w[1], a) : -1;
        bad(p >= 0 && p < b ? p : a, why || tr('This math is not finished'));
        return `<code class="bad">${esc(src.slice(a, b).trim())}</code>`;
      }
    }
    /* rows of an aligned display, split at \\ outside braces and inner environments */
    function rows(a, b) {
      const out = [];
      let d = 0,
        from = a;
      const re = /%|\\begin\b|\\end\b|\\\\|\\.|[{}]/gs;
      let m;
      re.lastIndex = a;
      while ((m = re.exec(src)) && m.index < b) {
        const t = m[0];
        if (t === '%') {
          re.lastIndex = past(m.index);
          continue;
        }
        if (t === '\\begin' || t === '{') d++;
        else if (t === '\\end' || t === '}') d--;
        else if (t === '\\\\' && d === 0) (out.push([from, m.index]), (from = m.index + 2));
      }
      out.push([from, b]);
      return out;
    }
    function mathEnv(name, a, b, p) {
      const base = name.replace('*', ''),
        star = name !== base || base === 'displaymath' || base === 'math';
      let pre = '';
      if (base === 'alignat') {
        const g = arg(a, b, 'begin{alignat}');
        pre = `{${str(g)}}`;
        a = g.end;
      }
      if (base === 'math') return tex(a, b, false);
      const many = /^(align|gather|eqnarray|alignat|flalign)$/.test(base),
        R = many ? rows(a, b) : [[a, b]],
        tags = R.map(([x, y]) => {
          const s = src.slice(x, y),
            own = /\\tag\*?\s*\{([^{}]*)\}/.exec(s),
            l = /\\label\s*\{([^{}]*)\}/.exec(s);
          if (!s.trim() || star || /\\(notag|nonumber)\b/.test(s)) {
            if (own && l) label(l[1].trim(), own[1]);
            return '';
          }
          const n = own ? own[1] : step('equation');
          if (l) (label(l[1].trim(), String(n)), (last = String(n)));
          return own ? '' : `\\tag{${n}}`;
        });
      const env = { eqnarray: 'align', flalign: 'align', multline: 'gather', equation: '' }[base] ?? (many ? base : '');
      const clean = (s) => (base === 'eqnarray' ? s.replace(/&\s*(=|<|>|\\le|\\ge|\\leq|\\geq)\s*&/g, '&$1 ') : s);
      const whole = R.map(
        ([x, y], k) =>
          clean(
            src
              .slice(x, y)
              .replace(/(^|[^\\])%[^\n]*/g, '$1')
              .replace(/\\label\s*\{[^{}]*\}/g, ''),
          ).trimEnd() + (many ? tags[k] : ''),
      ).join('\\\\');
      return `<div class="eqd"${at(p)}>${tex(a, b, true, () => {
        const s = refs(whole).replace(/\n\s*\n/g, '\n');
        return env
          ? `\\begin{${env}*}${pre}${s}\\end{${env}*}`
          : base === 'multline'
            ? `\\begin{gather*}${s}\\end{gather*}`
            : /\\\\/.test(s) && !/\\begin/.test(s)
              ? `\\begin{gather*}${s}${tags[0]}\\end{gather*}`
              : s + tags[0];
      })}</div>`;
    }

    /* ---- lists, tables and figures ---- */
    function list(name, a, b, p, depth) {
      const o = group(a, b, '['),
        items = [],
        opt = o && /\S/.test(src[a] || '') ? str(o) : '';
      if (o && src[a] === '[') a = o.end;
      const re = /%|\\begin\s*\{(\w+\*?)\}|\\end\s*\{\w+\*?\}|\\item(?![A-Za-z])|\\./gs;
      let d = 0,
        m;
      re.lastIndex = a;
      while ((m = re.exec(src)) && m.index < b) {
        if (m[0] === '%') {
          re.lastIndex = past(m.index);
          continue;
        }
        if (m[0].startsWith('\\begin')) d++;
        else if (m[0].startsWith('\\end')) d--;
        else if (m[0] === '\\item' && !d) items.push({ p: m.index, a: m.index + 5 });
      }
      if (
        src
          .slice(a, items[0]?.p ?? b)
          .replace(/%.*/g, '')
          .replace(/\\(setlength|setcounter|addtocounter)\s*\{[^{}]*\}\s*\{[^{}]*\}|\\\w+/g, '')
          .trim()
      )
        bad(a, tr('Text in a list has to come after \\item'));
      if (!items.length) return (bad(p, tr('This list has no \\item')), '');
      const how = /\\(alph|Alph|roman|Roman|arabic)\*/.exec(opt),
        short = /^\W*([aAiI1])\W*$/.exec(opt),
        F = {
          alph,
          Alph: (n) => alph(n).toUpperCase(),
          roman,
          Roman: (n) => roman(n).toUpperCase(),
          arabic: String,
          a: alph,
          A: (n) => alph(n).toUpperCase(),
          i: roman,
          I: (n) => roman(n).toUpperCase(),
          1: String,
        };
      const pat = /label\s*=\s*\{?((?:[^{},]|\{[^{}]*\})*)/.exec(opt)?.[1],
        level = Math.min(depth, 3);
      let n = 0;
      const body = items
        .map((it, k) => {
          const g = src[blank(it.a, b)] === '[' ? group(it.a, b, '[') : null,
            end = items[k + 1]?.p ?? b;
          let mark = '';
          if (g) mark = run(g.a, g.b, true);
          else if (name === 'enumerate') {
            n++;
            const v = how ? F[how[1]](n) : '';
            mark = esc(
              how
                ? pat
                    .replace(/\\text\w+\{([^{}]*)\}/g, '$1')
                    .replace(/\\(alph|Alph|roman|Roman|arabic)\*/, v)
                    .replace(/[{}\\]/g, '')
                : short
                  ? opt.replace(short[1], F[short[1]](n))
                  : MARK[level](n),
            );
            last = mark.replace(/[().]/g, '');
          } else if (name === 'itemize') mark = ['•', '–', '∗', '·'][level];
          const inside = run(g ? g.end : it.a, end, false, depth + 1).replace(/^<p[^>]*>([\s\S]*?)<\/p>/, '$1');
          return name === 'description'
            ? `<li${at(it.p)}><b>${mark}</b> ${inside}</li>`
            : `<li${at(it.p)}><span class="mk">${mark}</span>${inside}</li>`;
        })
        .join('');
      return `<${name === 'enumerate' ? 'ol' : 'ul'} class="${name === 'description' ? 'dl' : 'li'}">${body}</${name === 'enumerate' ? 'ol' : 'ul'}>`;
    }
    function table(a, b, p, name) {
      if (name !== 'tabular') a = arg(a, b, name).end;
      const pos = group(a, b, '[');
      if (pos && src[blank(a, b)] === '[') a = pos.end;
      const g = arg(a, b, `begin{${name}}`),
        spec = str(g)
          .replace(/[@!>]\{[^{}]*\}/g, '')
          .replace(/\*\{(\d+)\}\{([^{}]*)\}/g, (_, n, s) => s.repeat(Math.min(+n, 20))),
        cols = [];
      let bar = false;
      for (const m of spec.matchAll(/\||([lcrX])|([pmb])\{[^{}]*\}/g))
        if (m[0] === '|') cols.length ? (cols.at(-1).r = true) : (bar = true);
        else cols.push({ al: { c: 'center', r: 'right' }[m[1]] || 'left' });
      const R = rows(g.end, b),
        LINE = /^\s*((?:\\(?:hline|toprule|midrule|bottomrule|cline\s*\{[^{}]*\})\s*)+)/;
      let html = '',
        foot = false;
      R.forEach(([x, y], k) => {
        const o = k && group(x, y, '['),
          lead = o && src[blank(x, y)] === '[' ? o.end : x,
          h = LINE.exec(src.slice(lead, y)),
          from = lead + (h ? h[0].length : 0);
        if (k === R.length - 1 && !src.slice(from, y).replace(/%.*/g, '').trim()) return (foot = !!h);
        const cells = [];
        let d = 0,
          at0 = from,
          math = false;
        for (let i = from; i < y; i++) {
          const c = src[i];
          if (c === '\\') i++;
          else if (c === '%') i = past(i);
          else if (c === '{') d++;
          else if (c === '}') d--;
          else if (c === '$') math = !math;
          else if (c === '&' && !d && !math) (cells.push([at0, i]), (at0 = i + 1));
        }
        cells.push([at0, y]);
        if (cells.length > cols.length && cols.length)
          bad(
            from,
            tr.n(
              'This row has {cells} cells, but the table has {n} column',
              'This row has {cells} cells, but the table has {n} columns',
              cols.length,
              { cells: cells.length },
            ),
          );
        html += `<tr${at(from)} class="${h ? 'hl' : ''}">${cells
          .map(([u, v], c) => {
            const m = /^\s*\\multicolumn\s*\{(\d+)\}\s*\{([^{}]*)\}\s*/.exec(src.slice(u, v)),
              q = m && arg(u + m[0].length, v, 'multicolumn'),
              al = m ? { c: 'center', r: 'right' }[m[2].replace(/\|/g, '')] || 'left' : cols[c]?.al || 'left';
            return `<td${m ? ` colspan="${Math.min(+m[1], 20)}"` : ''} class="${al} ${cols[c]?.r || (m && /\|$/.test(m[2])) ? 'br' : ''} ${bar && !c ? 'bl' : ''}">${q ? run(q.a, q.b, true) : run(u, v, true)}</td>`;
          })
          .join('')}</tr>`;
      });
      return `<table class="tab ${foot ? 'foot' : ''}"${at(p)}>${html}</table>`;
    }
    function image(i, to) {
      const o = src[blank(i, to)] === '[' ? group(i, to, '[') : null,
        g = arg(o ? o.end : i, to, 'includegraphics'),
        name = str(g),
        id = /^fig-([\w-]+)$/.exec(name)?.[1],
        u = id && Figs.src(id),
        w = o && /width\s*=\s*([\d.]*)\s*\\(?:text|line|column)width/.exec(str(o)),
        cm = o && /width\s*=\s*([\d.]+)\s*(cm|in|pt|mm)/.exec(str(o)),
        pc = w ? (w[1] === '' ? 100 : w[1] * 100) : cm ? (cm[1] * { cm: 1, in: 2.54, pt: 0.0353, mm: 0.1 }[cm[2]]) / 0.165 : 60;
      if (!u) bad(i, tr('The picture “{name}” is not in this lab. Add it with Insert, Figure', { name }));
      return {
        end: g.end,
        html: u
          ? `<img src="${u}" alt="" style="width:${Math.min(100, Math.max(5, pc)).toFixed(0)}%">`
          : `<span class="noimg">${esc(name || tr('Picture'))}</span>`,
      };
    }

    function env(name, a, i, to, depth) {
      const v = close(name, a, to);
      if (!v) bad(i, tr('{sign} has no matching {other}', { sign: `\\begin{${name}}`, other: `\\end{${name}}` }));
      const b = v ? v.b : to,
        end = v ? v.end : to,
        base = name.replace(/\*$/, '');
      const html = (() => {
        if (name === 'document') return run(a, b, false, depth);
        if (MATHENV.test(name)) return mathEnv(name, a, b, i);
        if (INNER.test(name))
          return (
            bad(i, tr('{name} only works inside math, such as \\[ … \\]', { name })),
            `<div class="eqd"${at(i)}>${tex(i, end, true)}</div>`
          );
        if (/^(itemize|enumerate|description)$/.test(name)) return list(name, a, b, i, depth);
        if (/^(tabular|tabularx|tabular\*|longtable)$/.test(name)) return table(a, b, i, name === 'longtable' ? 'tabular' : name);
        if (name === 'proof') {
          const g = src[a] === '[' ? group(a, b, '[') : null,
            x = run(g ? g.end : a, b, false, depth),
            h = `<i>${g ? run(g.a, g.b, true) : 'Proof'}.</i> `;
          return `<div class="prf"${at(i)}>${/^<p[^>]*>/.test(x) ? x.replace(/^<p[^>]*>/, (m) => m + h) : `<p>${h}</p>${x}`}${/class="qed"/.test(x) ? '' : '<span class="qed">□</span>'}</div>`;
        }
        if (own[name] || THM[base]) {
          const t = own[name] || { name: THM[base], key: base, star: name !== base },
            g = src[a] === '[' ? group(a, b, '[') : null;
          uses.add(base);
          const n = t.star ? '' : ` ${step(t.key)}`;
          if (n) last = n.trim();
          const h = `<b>${esc(t.name)}${n}</b>${g ? ` (${run(g.a, g.b, true)})` : ''}<b>.</b> `,
            x = run(g ? g.end : a, b, false, depth);
          return `<div class="thm ${UPRIGHT.test(t.key) ? 'up' : ''}"${at(i)}>${/^<p[^>]*>/.test(x) ? x.replace(/^<p[^>]*>/, (m) => m + h) : `<p>${h}</p>${x}`}</div>`;
        }
        if (/^(figure|table)$/.test(base)) {
          const o = src[blank(a, b)] === '[' ? group(a, b, '[') : null;
          const was = last,
            x = run(o ? o.end : a, b, false, depth, base);
          if (last === was) last = '';
          return `<div class="flt"${at(i)}>${x}</div>`;
        }
        if (/^(center|flushleft|flushright|quote|quotation|abstract|verse)$/.test(name))
          return `<div class="${name}"${at(i)}>${name === 'abstract' ? '<p class="abt"><b>Abstract</b></p>' : ''}${run(a, b, false, depth)}</div>`;
        if (/^(verbatim|lstlisting)\*?$/.test(name))
          return `<pre${at(i)}>${esc(
            src
              .slice(a, b)
              .replace(/^(\[[^\]]*\])?\n/, '')
              .trimEnd(),
          )}</pre>`;
        if (name === 'comment') return '';
        if (name === 'minipage')
          return `<div${at(i)}>${run(arg(src[a] === '[' ? group(a, b, '[').end : a, b, name).end, b, false, depth)}</div>`;
        if (name === 'tikzpicture')
          return (
            bad(i, tr('TikZ pictures can’t be shown here. They stay in the file you export')),
            `<div class="noimg"${at(i)}>${tr('TikZ picture')}</div>`
          );
        if (name === 'thebibliography') return (bad(i, tr('References can’t be shown here')), '');
        bad(i, name ? tr('Unknown environment: {name}', { name }) : tr('This environment has no name'));
        return run(a, b, false, depth);
      })();
      return { html, end };
    }

    /* definitions are read wherever they stand */
    function define(name, i, to) {
      if (name === 'DeclareMathOperator') {
        const s = src[i] === '*',
          g = arg(s ? i + 1 : i, to, name),
          h = arg(g.end, to, name);
        macros[str(g)] = `\\operatorname${s ? '*' : ''}{${str(h)}}`;
        return h.end;
      }
      if (name === 'newtheorem') {
        const s = src[i] === '*',
          g = arg(s ? i + 1 : i, to, name),
          o = src[blank(g.end, to)] === '[' ? group(g.end, to, '[') : null,
          h = arg(o ? o.end : g.end, to, name),
          z = src[h.end] === '[' ? group(h.end, to, '[') : null;
        own[str(g)] = { name: str(h), key: o ? str(o) : str(g), star: s };
        return z ? z.end : h.end;
      }
      if (name === 'def') {
        const m = /^\s*(\\[A-Za-z]+)((?:#\d)*)/.exec(src.slice(i, i + 80));
        if (!m) return i;
        const g = arg(i + m[0].length, to, name);
        macros[m[1]] = str(g);
        words[m[1].slice(1)] = { n: m[2].length / 2, a: g.a, b: g.b };
        return g.end;
      }
      const g = arg(src[i] === '*' ? i + 1 : i, to, name),
        o = src[blank(g.end, to)] === '[' ? group(g.end, to, '[') : null,
        d = o && src[blank(o.end, to)] === '[' ? group(o.end, to, '[') : null,
        h = arg((d || o || g).end, to, name),
        k = str(g).replace(/[{}\s]/g, '');
      if (!/^\\([A-Za-z]+|.)$/.test(k)) return (bad(i, tr('{name} needs a name such as \\R', { name: `\\${name}` })), h.end);
      macros[k] = str(h);
      words[k.slice(1)] = { n: +(o ? str(o) : 0) || 0, a: h.a, b: h.b };
      return h.end;
    }

    /* ---- text. inline: inside an argument, so without paragraphs ---- */
    function run(i, to, inline, depth = 0, float = '') {
      const out = [];
      let buf = '',
        from = -1,
        wraps = [];
      if (++deep > 60) {
        deep--;
        return '';
      }
      const add = (h, p) => {
        if (from < 0 && h.trim()) from = p;
        buf += h;
      };
      const flush = () => {
        const t = (
          buf +
          wraps
            .reverse()
            .map((w) => `</${w}>`)
            .join('')
        ).trim();
        wraps.reverse();
        if (t.replace(/<\/?(b|i|em|code)>/g, '').trim()) out.push(inline ? t : `<p${at(from)}>${t}</p>`);
        buf = wraps.map((w) => `<${w}>`).join('');
        from = -1;
      };
      const block = (h) => {
        inline ? (buf += h) : (flush(), h && out.push(h));
      };
      while (i < to) {
        const c = src[i],
          p = i;
        if (c === '%') {
          i = Math.min(to, past(i) + 1);
          while (i < to && /[ \t]/.test(src[i])) i++;
          if (src[i] === '\n') i--;
          continue;
        }
        if (/\s/.test(c)) {
          const e = blank(i, to),
            s = src.slice(i, e);
          i = e;
          if (/\n[^\S\n]*\n/.test(s) && !inline) flush();
          else buf += ' ';
          continue;
        }
        if (c === '$') {
          const two = src[i + 1] === '$',
            a = i + (two ? 2 : 1);
          let e = a;
          while (e < to && src[e] !== '$' && !/^\n[^\S\n]*\n/.test(src.slice(e, e + 60))) e += src[e] === '\\' ? 2 : 1;
          e = Math.min(e, to);
          if (src[e] !== '$') {
            bad(p, tr('This {sign} has no matching {sign}', { sign: two ? '$$' : '$' }));
            add(`<code class="bad">${esc(src.slice(p, e).trim())}</code>`, p);
            i = e;
            continue;
          }
          if (two) {
            if (src[e + 1] !== '$') bad(e, tr('Math that starts with $$ has to end with $$'));
            block(`<div class="eqd"${at(p)}>${tex(a, e, true)}</div>`);
            i = e + (src[e + 1] === '$' ? 2 : 1);
          } else (add(tex(a, e, false), p), (i = e + 1));
          continue;
        }
        if (c === '{') {
          const g = group(i, to),
            n = wraps.length;
          if (g.open) bad(p, 'This { is never closed');
          const h = run(g.a, g.b, true, depth);
          add(h, p);
          wraps.length = n;
          i = g.end;
          continue;
        }
        if (c === '}') {
          bad(p, 'There is a } without a {');
          i++;
          continue;
        }
        if (c === '~') {
          buf += '\u00a0';
          i++;
          continue;
        }
        if (c === '`') {
          const n = src[i + 1] === '`' ? 2 : 1;
          add(n > 1 ? '“' : '‘', p);
          i += n;
          continue;
        }
        if (c === "'") {
          const n = src[i + 1] === "'" ? 2 : 1;
          add(n > 1 ? '”' : '’', p);
          i += n;
          continue;
        }
        if (c === '-') {
          const n = /^-{1,3}/.exec(src.slice(i, Math.min(to, i + 3)))[0].length;
          add(['-', '–', '—'][n - 1], p);
          i += n;
          continue;
        }
        if (c === '^' || c === '_') {
          const w =
            src
              .slice(Math.max(0, i - 6), i + 8)
              .split(/\s/)
              .find((x) => x.includes(c)) || c;
          bad(
            p,
            tr('{sign} only works in math. Put $ signs around it, as in {example}', {
              sign: c,
              example: `$${/^[\w^{}+-]+$/.test(w) && w.length > 2 ? w : `x${c}2`}$`,
            }),
          );
          add(`<code class="bad">${c}</code>`, p);
          i++;
          continue;
        }
        if (c === '&') {
          bad(p, tr('Use \\& for an “and” sign'));
          add('&amp;', p);
          i++;
          continue;
        }
        if (c === '#') {
          bad(p, 'Use \\# for a number sign');
          add('#', p);
          i++;
          continue;
        }
        if (c !== '\\') {
          const m = /^[^\\%\s${}~`'\-^_&#]+/.exec(src.slice(i, Math.min(to, i + 400)))[0];
          add(esc(m), p);
          i += m.length;
          continue;
        }

        /* a command */
        const m = /^\\([A-Za-z]+\*?|[\s\S])/.exec(src.slice(i, Math.min(to, i + 60))),
          raw = m?.[1] ?? '',
          name = raw.replace(/(?<=\w)\*$/, '');
        i += m ? m[0].length : 1;
        if (raw === '[' || raw === '(') {
          const e = src.indexOf(raw === '[' ? '\\]' : '\\)', i),
            stop = src.slice(i, e < 0 ? to : e).search(/\n[^\S\n]*\n/),
            ok = e >= 0 && e < to && (stop < 0 || raw === '[');
          const z = ok ? e : stop >= 0 ? i + stop : to;
          if (!ok) bad(p, tr('{sign} has no matching {other}', { sign: `\\${raw}`, other: raw === '[' ? '\\]' : '\\)' }));
          if (raw === '[') {
            const l = /\\label\s*\{([^{}]*)\}/.exec(src.slice(i, z));
            if (l) bad(p, 'A label needs a numbered equation. Use \\begin{equation}');
          }
          if (!ok) add(`<code class="bad">${esc(src.slice(p, z).trim())}</code>`, p);
          else
            raw === '['
              ? block(
                  `<div class="eqd"${at(p)}>${tex(i, z, true, (s) => (/\\\\/.test(s) && !/\\begin/.test(s) ? `\\begin{gathered}${s}\\end{gathered}` : s))}</div>`,
                )
              : add(tex(i, z, false), p);
          i = ok ? e + 2 : z;
          continue;
        }
        if (raw === ']' || raw === ')') {
          bad(p, tr('{sign} without {other} before it', { sign: `\\${raw}`, other: raw === ']' ? '\\[' : '\\(' }));
          continue;
        }
        if (raw === '\\' || raw === 'newline') {
          const o = src[i] === '*' ? i + 1 : i,
            g = src[o] === '[' ? group(o, to, '[') : null;
          i = g ? g.end : o;
          if (!inline || buf.trim()) buf += '<br>';
          continue;
        }
        if (name === 'begin') {
          const g = arg(i, to, 'begin'),
            n = str(g);
          const r = env(n, g.end, p, to, depth);
          MATHENV.test(n) && n.startsWith('math') ? add(r.html, p) : n === 'document' ? (flush(), out.push(r.html)) : block(r.html);
          i = n === 'document' ? to : r.end;
          continue;
        }
        if (name === 'end') {
          const g = arg(i, to, 'end');
          bad(p, tr('{sign} without {other} before it', { sign: `\\end{${str(g)}}`, other: `\\begin{${str(g)}}` }));
          i = g.end;
          continue;
        }
        if (/^((re)?newcommand|providecommand|def|DeclareMathOperator|newtheorem)$/.test(name)) {
          i = define(name, raw.endsWith('*') ? i - 1 : i, to);
          continue;
        }
        if (words[name]) {
          const w = words[name],
            args = [];
          for (let k = 0; k < w.n; k++) {
            const g = arg(i, to, name);
            args.push(g);
            i = g.end;
          }
          if (!w.n) {
            if (/[ \t]/.test(src[i] || '') && /^[A-Za-z]+$/.test(name)) i = blank(i, to);
            add(run(w.a, w.b, true, depth), p);
          } else {
            const text = src.slice(w.a, w.b).replace(/#(\d)/g, (_, k) => (args[k - 1] ? src.slice(args[k - 1].a, args[k - 1].b) : ''));
            const sub = pass(text, known, { macros: { ...macros }, words: { ...words }, deep: deep + 1 });
            sub.errors.forEach((e) => bad(p, e.text));
            add(sub.html.replace(/^<p[^>]*>([\s\S]*)<\/p>$/, '$1'), p);
          }
          continue;
        }
        if (/^(sub)*section$|^(sub)?paragraph$|^chapter$|^part$/.test(name)) {
          const o = src[i] === '[' ? group(i, to, '[') : null,
            g = arg(o ? o.end : i, to, name),
            star = raw.endsWith('*'),
            lv = name === 'section' || name === 'chapter' || name === 'part' ? 1 : name === 'subsection' ? 2 : 3;
          i = g.end;
          if (/paragraph/.test(name)) {
            flush();
            add(`<b>${run(g.a, g.b, true)}</b>\u2003`, p);
            continue;
          }
          let n = '';
          if (!star) {
            if (lv === 1) count.s2 = count.s3 = 0;
            if (lv === 2) count.s3 = 0;
            step('s' + lv);
            n = last = [count.s1 || 0, count.s2, count.s3].slice(0, lv).join('.');
          }
          block(`<h${lv + 1}${at(p)}>${n ? `<span class="num">${n}</span>` : ''}${run(g.a, g.b, true)}</h${lv + 1}>`);
          continue;
        }
        if (WRAP[name]) {
          const g = arg(i, to, name);
          add(`<${WRAP[name]}${name === 'textsc' ? ' class="sc"' : ''}>${run(g.a, g.b, true, depth)}</${WRAP[name]}>`, p);
          i = g.end;
          continue;
        }
        if (SWITCH[name]) {
          i = blank(i, to);
          const t = SWITCH[name];
          buf += `<${t}>`;
          wraps.push(t);
          continue;
        }
        if (raw in SIGNS && Object.hasOwn(SIGNS, raw)) {
          add(esc(SIGNS[raw]), p);
          if (/[A-Za-z]$/.test(raw)) {
            if (src[i] === '{' && src[i + 1] === '}') i += 2;
            else if (/[ \t]/.test(src[i] || '')) i = blank(i, to);
          }
          continue;
        }
        if (Object.hasOwn(ACCENT, raw) && (!/[A-Za-z]/.test(raw) || /[{\s]/.test(src[i] || ''))) {
          const g = arg(i, to, raw),
            t = src.slice(g.a, g.b).replace(/^\\([ij])$/, '$1');
          add(esc((t[0] || '') + ACCENT[raw] + t.slice(1)).normalize('NFC'), p);
          i = g.end;
          continue;
        }
        if (name === 'label') {
          const g = arg(i, to, name);
          label(str(g), last);
          i = g.end;
          continue;
        }
        if (/^(ref|eqref|autoref|cref|Cref|pageref)$/.test(name)) {
          const g = arg(i, to, name),
            k = str(g),
            v = known[k];
          if (v === undefined && !opts.first) bad(p, tr('There is no {label}', { label: `\\label{${k}}` }));
          add(name === 'eqref' ? `(${esc(v || '??')})` : esc(v || '??'), p);
          i = g.end;
          continue;
        }
        if (name === 'cite') {
          const o = src[i] === '[' ? group(i, to, '[') : null,
            g = arg(o ? o.end : i, to, name);
          add(`[${esc(str(g))}${o ? `, ${run(o.a, o.b, true)}` : ''}]`, p);
          i = g.end;
          continue;
        }
        if (name === 'footnote') {
          const g = arg(i, to, name);
          notes.push(run(g.a, g.b, true));
          add(`<sup>${notes.length}</sup>`, p);
          i = g.end;
          continue;
        }
        if (name === 'url' || name === 'href') {
          const g = arg(i, to, name),
            u = str(g).replace(/\\([%#&_])/g, '$1'),
            h = name === 'href' ? arg(g.end, to, name) : null,
            t = h ? run(h.a, h.b, true) : `<code>${esc(u)}</code>`;
          add(/^https?:\/\//i.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${t}</a>` : t, p);
          i = (h || g).end;
          continue;
        }
        if (name === 'includegraphics') {
          const r = image(i, to);
          add(r.html, p);
          i = r.end;
          continue;
        }
        if (name === 'caption') {
          const g = arg(src[i] === '[' ? group(i, to, '[').end : i, to, name);
          let h = run(g.a, g.b, true);
          if (float) {
            last = String(step(float));
            h = `<b>${float === 'table' ? 'Table' : 'Figure'} ${last}:</b> ${h}`;
          }
          block(`<p class="cap"${at(p)}>${h}</p>`);
          i = g.end;
          continue;
        }
        if (/^(title|author|date)$/.test(name)) {
          const g = arg(i, to, name);
          meta[name] = name === 'date' && !str(g) ? '' : run(g.a, g.b, true);
          i = g.end;
          continue;
        }
        if (name === 'maketitle') {
          if (!meta.title) bad(p, 'Add a \\title{…} before \\maketitle');
          block(
            `<header${at(p)}><h1>${meta.title || ''}</h1>${meta.author ? `<p>${meta.author}</p>` : ''}${meta.date ? `<p>${meta.date}</p>` : ''}</header>`,
          );
          continue;
        }
        if (name === 'today') {
          add(esc(new Date().toLocaleDateString('en-US', { dateStyle: 'long' })), p);
          continue;
        }
        if (name === 'par') {
          inline ? (buf += ' ') : flush();
          continue;
        }
        if (name === 'item') {
          bad(p, '\\item only works inside a list, such as \\begin{itemize}');
          continue;
        }
        if (/^(qed|qedhere|qedsymbol|blacksquare)$/.test(name)) {
          add('<span class="qed">□</span>', p);
          continue;
        }
        if (name === 'verb') {
          const e = src.indexOf(src[i], i + 1);
          add(`<code>${esc(src.slice(i + 1, e < 0 ? to : e))}</code>`, p);
          i = e < 0 ? to : e + 1;
          continue;
        }
        if (/^(textcolor|color|colorbox)$/.test(name)) {
          const g = arg(i, to, name);
          i = g.end;
          if (name !== 'color') {
            const h = arg(i, to, name);
            add(run(h.a, h.b, true), p);
            i = h.end;
          }
          continue;
        }
        if (/^rule$/.test(name)) {
          i = arg(arg(i, to, name).end, to, name).end;
          continue;
        }
        if (Object.hasOwn(EAT, name)) {
          while (src[i] === '[') i = group(i, to, '[').end;
          for (let k = 0; k < EAT[name]; k++) i = arg(i, to, name).end;
          while (EAT[name] && src[i] === '[') i = group(i, to, '[').end;
          continue;
        }
        if (SKIP.test(name)) {
          if (/[ \t]/.test(src[i] || '')) i = blank(i, to);
          continue;
        }
        if (/^(input|include|bibliography)$/.test(name)) {
          const g = arg(i, to, name);
          bad(p, tr('Other files, such as “{x}”, can’t be read here', { x: str(g) }));
          i = g.end;
          continue;
        }
        if (!raw.trim()) {
          buf += ' ';
          continue;
        }
        const math = MATHONLY.test(name) || macros['\\' + name];
        bad(
          p,
          math
            ? tr('{name} only works in math. Put $ signs around it', { name: `\\${name}` })
            : tr('Unknown command {name}', { name: `\\${name}` }),
        );
        add(`<code class="bad">\\${esc(name)}</code>`, p);
      }
      flush();
      deep--;
      return out.join(inline ? ' ' : '');
    }

    Object.assign(macros, opts.macros);
    /* what the calling text defined can't be reached by position here, so only its math is known */
    deep = opts.deep || 0;
    const head = /\\begin\s*\{document\}/.exec(src);
    if (head && /\\documentclass/.test(src.slice(0, head.index))) run(0, head.index, false);
    let html = run(head ? head.index : 0, src.length, false);
    if (notes.length) html += `<ol class="fn">${notes.map((n) => `<li>${n}</li>`).join('')}</ol>`;
    return { html, errors: errors.sort((a, b) => a.line - b.line), labels, uses: [...uses], own: Object.keys(own), macros };
  }
  let memo = null;
  function render(src) {
    src = String(src || '');
    const key =
      src +
      '\u0001' +
      Figs.ids(src)
        .map((k) => (Figs.src(k) ? 1 : 0))
        .join('');
    if (memo?.key === key) return memo.out;
    const a = pass(src, {}, { first: true }),
      out = Object.keys(a.labels).length || /\\(eq|auto|c|C|page)?ref\b/.test(src) ? pass(src, a.labels, {}) : a;
    memo = { key, out };
    return out;
  }

  /* ---- Markdown with $formulas$, which plans, samples and older labs use, as LaTeX ---- */
  function fromMd(md) {
    const run = (s) => {
      const kept = [],
        keep = (h) => `\u0001${kept.push(h) - 1}\u0001`;
      s = s
        .replace(/\\\$/g, () => keep('\\$'))
        .replace(/&#124;/g, '|')
        .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => keep(`\n\\[\n  ${t.trim()}\n\\]\n`))
        .replace(/\$([^$\n]+?)\$/g, (m) => keep(m));
      return s
        .replace(/[&%#_{}]/g, '\\$&')
        .replace(/~/g, '\\textasciitilde{}')
        .replace(/\^/g, '\\textasciicircum{}')
        .replace(/∎/g, '\\qed')
        .replace(/≤/g, '$\\le$')
        .replace(/≥/g, '$\\ge$')
        .replace(/"([^"]*)"/g, "``$1''")
        .replace(/[“]/g, '``')
        .replace(/[”]/g, "''")
        .replace(/\*\*(.+?)\*\*/g, '\\textbf{$1}')
        .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1\\emph{$2}')
        .replace(/\u0001(\d+)\u0001/g, (_, i) => kept[i])
        .replace(/[ \t]*\n[ \t]*\n+/g, '\n')
        .replace(/\n[ \t]+(?=\S)(?!\s*\\\])/g, (m) => m)
        .trim();
    };
    const out = [];
    let proof = false;
    const end = () => {
      if (proof) (out.push('\\end{proof}'), (proof = false));
    };
    for (const b of Blocks(md)) {
      const h =
          b.t === 'p'
            ? /^\*\*(Theorem|Lemma|Claim|Proposition|Corollary|Definition|Remark|Example|Proof)((?: [\d.]*\d)?)(?: \(([^)]*)\))?\.?\*\*\s*/i.exec(
                b.s,
              )
            : null,
        k = h?.[1].toLowerCase();
      if (h || b.t === 'h') end();
      if (k === 'proof') {
        proof = true;
        const t = run(b.s.slice(h[0].length).replace(/\s*∎\s*$/, ''));
        out.push(`\\begin{proof}${t ? '\n' + t : ''}`);
        if (/∎\s*$/.test(b.s)) end();
        continue;
      }
      if (h) {
        out.push(`\\begin{${k}}${h[3] ? `[${run(h[3])}]` : ''}\n${run(b.s.slice(h[0].length))}\n\\end{${k}}`);
        continue;
      }
      if (b.t === 'h') out.push(`\\section*{${run(b.s)}}`);
      else if (b.t === 'ul' || b.t === 'ol') {
        const e = b.t === 'ul' ? 'itemize' : 'enumerate';
        out.push(`\\begin{${e}}\n${b.items.map((l) => '  \\item ' + run(l)).join('\n')}\n\\end{${e}}`);
      } else if (b.t === 'table')
        out.push(
          `\\begin{center}\n\\begin{tabular}{|${'l|'.repeat(Math.max(...b.rows.map((r) => r.length)))}}\n\\hline\n${b.rows.map((r) => r.map(run).join(' & ') + ' \\\\ \\hline').join('\n')}\n\\end{tabular}\n\\end{center}`,
        );
      else if (b.t === 'fig') out.push(figure(b.id, run(b.s), b.w / 100));
      else {
        const qed = proof && /∎\s*$/.test(b.s);
        out.push(run(qed ? b.s.replace(/\s*∎\s*$/, '') : b.s));
        if (qed) end();
      }
    }
    end();
    /* no empty line between \begin{proof} and its text, or before its end */
    return out
      .join('\n\n')
      .replace(/\n\n\\end\{proof\}/g, '\n\\end{proof}')
      .replace(/(\\begin\{proof\})\n\n/g, '$1\n');
  }
  const figure = (id, cap = '', w = 0.6) =>
    `\\begin{figure}[h]\n  \\centering\n  \\includegraphics[width=${w}\\textwidth]{fig-${id}}\n  \\caption{${cap}}\n\\end{figure}`;

  /* the whole file, with the lines at the top that LaTeX needs. A file that already has them stays as it is */
  function file(body, title) {
    if (/\\documentclass/.test(body)) return body;
    const r = render(body),
      need = r.uses.filter((k) => !r.own.includes(k) && THM[k]),
      plain = need.filter((k) => !UPRIGHT.test(k)),
      up = need.filter((k) => UPRIGHT.test(k)),
      one = (k) =>
        `\\newtheorem{${k}}{${THM[k]}}\n${new RegExp(`\\\\begin\\{${k}\\*\\}`).test(body) ? `\\newtheorem*{${k}*}{${THM[k]}}\n` : ''}`;
    return `\\documentclass[11pt]{article}\n\\usepackage[utf8]{inputenc}\n\\usepackage[margin=1in]{geometry}\n\\usepackage{amsmath, amssymb, amsthm, graphicx, enumitem, hyperref}\n${plain.map(one).join('')}${up.length ? `\\theoremstyle{definition}\n${up.map(one).join('')}` : ''}\\title{${title.replace(/[\\{}]/g, '').replace(/[&%$#_]/g, '\\$&')}}\n\\date{}\n\\begin{document}\n\\maketitle\n\n${body.trim()}\n\n\\end{document}\n`;
  }
  return { render, fromMd, figure, file, THM };
})();
