/* The proof editor: the LaTeX with the proof assistant under it, and a preview that can be switched on beside or instead of it. */
const Proof = (() => {
  const t = $('tsrc'),
    pv = $('pv');
  let on,
    timer = 0,
    drawn = null,
    busy = '';
  const lineAt = (p = t.selectionStart) => t.value.slice(0, p).split('\n').length;
  /* typing through the browser keeps its undo */
  function type(text, a = t.selectionStart, b = t.selectionEnd, caret = text.length, caretEnd = caret) {
    t.focus();
    t.setSelectionRange(a, b);
    if (!(text ? document.execCommand('insertText', false, text) : a === b || document.execCommand('delete')))
      (t.setRangeText(text, a, b, 'end'), t.dispatchEvent(new InputEvent('input')));
    t.setSelectionRange(a + caret, a + caretEnd);
    paint();
  }

  /* ---- the source, in color, with a number for each line ---- */
  const WORDS =
    /(\\begin|\\end)(\s*\{)([^{}\n]*)(\})|((?<!\\)%.*)|(\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$\\]|\n(?!\s*\n))*?\$)|(\\(?:[A-Za-z]+\*?|.))|([{}])/g;
  function paint() {
    if (!on) return;
    const code = t.value,
      cur = lineAt(),
      bad = new Map((drawn?.errors || []).map((e) => [e.line, e.text])),
      notes = marks();
    let html = '',
      at = 0;
    const put = (c, s) =>
      (html += s
        .split('\n')
        .map((x) => (c && x ? `<i class="${c}">${esc(x)}</i>` : esc(x)))
        .join('\n'));
    for (const m of code.matchAll(WORDS)) {
      put('', code.slice(at, m.index));
      if (m[1]) (put('k', m[1]), put('c', m[2]), put('u', m[3]), put('c', m[4]));
      else put(m[5] ? 'c' : m[6] ? 'm' : m[7] ? 'k' : 'c', m[0]);
      at = m.index + m[0].length;
    }
    put('', code.slice(at));
    $('thl').innerHTML = html
      .split('\n')
      .map((x, i) => {
        const n = i + 1,
          v = notes.get(n);
        return `<div class="${n === cur ? 'cur ' : ''}${bad.has(n) ? 'erl' : ''}"><b class="${bad.has(n) ? 'e' : v ? v.verdict : ''}"${bad.has(n) || v ? ` data-n="${n}" title="${esc(bad.get(n) || v.note.replace(/\$/g, ''))}"` : ''}>${n}</b>${x || '<br>'}</div>`;
      })
      .join('');
  }
  /* the lines that the last check talks about */
  const place = (q) => {
    const s = t.value;
    let i = s.indexOf(q);
    if (i >= 0) return [i, i + q.length];
    const words = (x) => x.replace(/\\[A-Za-z]+/g, ' ').match(/\p{L}{3,}/gu) || [],
      key = words(q).slice(0, 12);
    if (!key.length) return null;
    const best = [...s.matchAll(/(?:[^\n]|\n(?!\s*\n))+/g)]
      .map((m) => [key.filter((w) => m[0].includes(w)).length, m])
      .sort((a, b) => b[0] - a[0])[0];
    return best && best[0] >= Math.ceil(key.length / 2) ? [best[1].index, best[1].index + best[1][0].length] : null;
  };
  function marks() {
    const out = new Map();
    if (on.check?.of === on.proof)
      for (const s of on.check.steps) {
        const p = s.verdict !== 'ok' && place(s.quote);
        if (p) out.set(lineAt(p[0]), s);
      }
    return out;
  }

  /* ---- the finished page ---- */
  const title = () => [lab.title || lab.doc?.name, on?.prob].filter(Boolean).join(', ') || tr('Proof');
  /* the page has the title that the exported file gets */
  function page(src) {
    const r = TexDoc.render(src);
    return { ...r, html: (/\\maketitle|\\documentclass/.test(src) ? '' : `<header><h1>${esc(title())}</h1></header>`) + r.html };
  }
  function draw() {
    if (!on) return;
    if (!seenPage()) return void ((drawn = page(on.proof)), errors(drawn), paint());
    const top = pv.scrollTop,
      empty = !on.proof.trim(),
      r = (drawn = page(on.proof));
    pv.firstElementChild.innerHTML = empty ? `<p class="soft">${tr('Your proof appears here as you write it.')}</p>` : r.html;
    /* a long equation gets smaller before it has to scroll */
    for (const e of pv.querySelectorAll('.katex-display'))
      if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) e.style.fontSize = Math.max(0.62, (e.clientWidth - 2) / e.scrollWidth) + 'em';
    pv.scrollTop = top;
    errors(r);
    paint();
    follow(false);
  }
  function errors(r) {
    const n = r.errors.length,
      b = $('verr');
    b.hidden = !n;
    b.textContent = tr.n('{n} LaTeX error', '{n} LaTeX errors', n);
    $('verrs').innerHTML = r.errors
      .map((e) => `<li><button data-line="${e.line}"><b>${tr('Line {n}', { n: e.line })}</b> ${esc(e.text)}.</button></li>`)
      .join('');
    if (!n) shut();
  }
  const shut = () => {
    $('verrs').hidden = true;
    $('verr').ariaExpanded = 'false';
  };
  $('verr').onclick = () => {
    $('verrs').hidden = !$('verrs').hidden;
    $('verr').ariaExpanded = String(!$('verrs').hidden);
  };
  $('verrs').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) go(+b.dataset.line);
  };
  /* the block that the cursor is in is marked on the page, and brought into view while writing */
  function follow(scroll) {
    const n = lineAt(),
      all = [...pv.querySelectorAll('[data-l]')],
      el = all.findLast((x) => +x.dataset.l <= n);
    pv.querySelectorAll('.here').forEach((x) => x.classList.remove('here'));
    if (!el || document.activeElement !== t) return;
    el.classList.add('here');
    const r = el.getBoundingClientRect(),
      v = pv.getBoundingClientRect();
    if (scroll && (r.top < v.top + 8 || r.top > v.bottom - 50)) pv.scrollBy({ top: r.top - v.top - v.height * 0.3 });
  }
  function go(line, select) {
    const L = t.value.split('\n'),
      a = L.slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0);
    App.reveal('work');
    if (!wideEnough()) preview(false);
    t.focus();
    select
      ? t.setSelectionRange(...select)
      : t.setSelectionRange(a + /^\s*/.exec(L[line - 1] || '')[0].length, a + /^\s*/.exec(L[line - 1] || '')[0].length);
    paint();
    const row = $('thl').children[line - 1],
      box = $('te');
    if (row) {
      const y = row.offsetTop;
      if (y < box.scrollTop + 10 || y > box.scrollTop + box.clientHeight - 60) box.scrollTop = y - box.clientHeight * 0.35;
      row.classList.add('glow');
    }
    follow(true);
  }
  pv.addEventListener('click', (e) => {
    if (!getSelection().isCollapsed || e.target.closest('a')) return;
    const el = e.target.closest('[data-l]');
    if (el) go(+el.dataset.l);
  });
  $('thl').addEventListener('click', (e) => {
    const n = +e.target.dataset.n;
    if (!n) return;
    const v = marks().get(n);
    if (v) (openPanel(true), panel(on.check.steps.indexOf(v)));
  });

  /* ---- the preview, beside the editor when there is room and in its place when there is not ---- */
  let view = Keep.get('preview', false);
  const pane = $('m-proof'),
    wideEnough = () => pane.clientWidth >= 760,
    seenPage = () => view;
  function fold() {
    const w = wideEnough();
    $('viewbox').hidden = !view;
    $('texbox').hidden = view && !w;
    $('g3').hidden = !(view && w);
    $('pt').classList.toggle('off', view && !w);
    $('pvb').ariaChecked = String(view);
    $('psp').classList.toggle('both', view && w);
  }
  function preview(yes) {
    view = yes;
    Keep.set('preview', yes);
    fold();
    if (on) draw();
  }
  $('pvb').onclick = () => {
    preview(!view);
    if (view) $('pvb').focus();
  };
  new ResizeObserver(() => {
    if (on) fold();
  }).observe(pane);
  pane.append($('pbar'), $('verrs'), $('psp'));
  {
    const g = $('g3'),
      set = (w) => {
        const W = pane.clientWidth;
        w = (Math.min(Math.max(w, 280), W - 320) / W) * 100;
        $('psp').style.setProperty('--ed', w + '%');
        Keep.set('ed', w);
      },
      was = Keep.get('ed');
    if (was) $('psp').style.setProperty('--ed', was + '%');
    g.onpointerdown = (e) => {
      g.setPointerCapture(e.pointerId);
      const from = $('texbox').offsetWidth - e.clientX;
      g.onpointermove = (m) => set(from + m.clientX);
      g.onpointerup = g.onpointercancel = () => (g.onpointermove = null);
    };
    g.ondblclick = () => ($('psp').style.removeProperty('--ed'), Keep.set('ed', undefined));
    g.onkeydown = (e) => {
      const d = { ArrowLeft: -24, ArrowRight: 24 }[e.key];
      if (d) (e.preventDefault(), set($('texbox').offsetWidth + d));
    };
  }

  /* ---- writing ---- */
  function changed() {
    on.proof = t.value;
    touch();
    paint();
    clearTimeout(timer);
    timer = setTimeout(() => {
      draw();
      if (!$('pab').contains(document.activeElement)) panel();
    }, 160);
  }
  t.addEventListener('input', () => {
    changed();
    complete();
  });
  let seen = -1;
  document.addEventListener('selectionchange', () => {
    if (!on || document.activeElement !== t || !t.offsetParent) return;
    if (t.selectionStart !== seen) {
      const was = seen;
      seen = t.selectionStart;
      paint();
      if (was >= 0) follow(true);
      if ($('comp').matches(':popover-open') && !word()) closeList();
    }
  });
  const ENV = { itemize: '  \\item ', enumerate: '  \\item ', description: '  \\item[] ', align: '  ', cases: '  ', tabular: '  ' };
  let leaving = false;
  t.addEventListener('keydown', (e) => {
    const a = t.selectionStart,
      b = t.selectionEnd,
      v = t.value,
      mod = e.ctrlKey || e.metaKey;
    if (e.isComposing) return;
    if ($('comp').matches(':popover-open')) {
      const l = [...$('comp').children],
        i = l.findIndex((x) => x.ariaSelected === 'true');
      if (/^Arrow(Up|Down)$/.test(e.key)) {
        e.preventDefault();
        l[i].ariaSelected = 'false';
        l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].ariaSelected = 'true';
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) return (e.preventDefault(), take(l[i]));
      if (e.key === 'Escape') return (e.preventDefault(), closeList());
    }
    if (mod && /^[bi]$/i.test(e.key)) return (e.preventDefault(), wrap(e.key.toLowerCase() === 'b' ? '\\textbf{' : '\\emph{'));
    if (mod || e.altKey) return;
    /* $ and { come in pairs */
    if (e.key === '$' && v[a - 1] !== '\\') {
      e.preventDefault();
      if (a !== b) return type(`$${v.slice(a, b)}$`);
      if (v[a] === '$' && !comment(v, a)) return t.setSelectionRange(a + 1, a + 1);
      if (comment(v, a) || /[A-Za-z0-9]/.test(v[a] || '')) return type('$');
      return type('$$', a, b, 1);
    }
    if (e.key === '{') {
      e.preventDefault();
      return a !== b
        ? type(`{${v.slice(a, b)}}`)
        : /[\s}$]|^$/.test(v[a] || '')
          ? type(v[a - 1] === '\\' ? '{' : '{}', a, b, 1)
          : type('{');
    }
    if (e.key === '}' && a === b && v[a] === '}' && v[a - 1] !== '\\') return (e.preventDefault(), t.setSelectionRange(a + 1, a + 1));
    if (
      e.key === 'Backspace' &&
      a === b &&
      ((v[a - 1] === '$' && v[a] === '$' && v[a - 2] !== '$' && v[a + 1] !== '$') ||
        (v[a - 1] === '{' && v[a] === '}' && v[a - 2] !== '\\'))
    )
      return (e.preventDefault(), type('', a - 1, a + 1, 0));
    const from = v.lastIndexOf('\n', a - 1) + 1,
      row = v.slice(from, a),
      pad = /^\s*/.exec(row)[0];
    /* Tab indents an empty line, unless Escape was pressed just before, so the keyboard can always leave */
    if (e.key === 'Escape') leaving = true;
    else if (e.key !== 'Tab') leaving = false;
    if (e.key === 'Tab' && !leaving && v && !e.shiftKey && a === b && !row.trim()) return (e.preventDefault(), type('  '));
    if (e.key !== 'Enter' || e.shiftKey || a !== b) return;
    const m = /\\begin\{([A-Za-z]+\*?)\}(?:\[[^\]\n]*\]|\{[^}\n]*\})*\s*$/.exec(row);
    /* a new environment gets its end, and a list its first item */
    if (m && count(v, 'begin', m[1]) > count(v, 'end', m[1])) {
      e.preventDefault();
      const rest = v[a] === '}' ? 1 : 0,
        mid = `\n${pad}${ENV[m[1].replace('*', '')] ?? ''}`;
      return type(`${mid}\n${pad}\\end{${m[1]}}`, a, a + rest, mid.length);
    }
    if (/^\s*\\item(\[[^\]]*\])?\s*$/.test(row) && !v.slice(a).split('\n')[0].trim()) {
      e.preventDefault();
      const next = v.slice(a),
        end = /^\s*\\end\{[^}]*\}/.exec(next);
      return end ? type('', Math.max(0, from - 1), a, end[0].length) : type('', from, a, 0);
    }
    if (/^\s*\\item\b/.test(row)) return (e.preventDefault(), type(`\n${pad}\\item `));
    if (pad) (e.preventDefault(), type(`\n${pad}`));
  });
  const comment = (v, a) => /(^|[^\\])%/.test(v.slice(v.lastIndexOf('\n', a - 1) + 1, a));
  const count = (v, w, n) => v.split(`\\${w}{${n}}`).length - 1;
  function wrap(open) {
    const a = t.selectionStart,
      b = t.selectionEnd,
      s = t.value.slice(a, b);
    type(`${open}${s}}`, a, b, open.length, open.length + s.length);
  }
  /* a block goes on lines of its own, below the line with the cursor if that has text */
  function block(text, caret = text.length, len = 0) {
    const v = t.value;
    let a = document.activeElement === t || t.selectionStart ? t.selectionStart : v.length;
    /* never inside a figure or a table: it goes after it */
    for (const m of v.matchAll(/\\begin\{(figure|table|tabular|center)\*?\}[\s\S]*?\\end\{\1\*?\}/g))
      if (a > m.index && a < m.index + m[0].length) a = m.index + m[0].length;
    const end = v.indexOf('\n', a) < 0 ? v.length : v.indexOf('\n', a),
      from = v.lastIndexOf('\n', a - 1) + 1,
      bare = !v.slice(from, end).trim(),
      at = bare ? from : end;
    const pre = !v.slice(0, at).trim() ? '' : /\n\s*\n[ \t]*$/.test(v.slice(0, at)) ? '' : bare ? '\n' : '\n\n',
      post = v.slice(end).trim() && !/^\s*\n\s*\n/.test(v.slice(end)) ? '\n' : '';
    type(pre + text + post, at, end, pre.length + caret, pre.length + caret + len);
  }
  const envs = (n, inside = '', opt = '') => {
    const head = `\\begin{${n}}${opt}\n${inside}`;
    block(`${head}\n\\end{${n}}`, head.length);
  };
  const table = () => {
    const head = '\\begin{center}\n\\begin{tabular}{|c|c|c|}\n  \\hline\n  ';
    block(
      `${head}$n$ & $T(n)$ & $2^n$ \\\\ \\hline\n  1 & 1 & 2 \\\\ \\hline\n  2 & 2 & 4 \\\\ \\hline\n\\end{tabular}\n\\end{center}`,
      head.length,
      3,
    );
  };

  /* ---- commands offered while one is typed ---- */
  const LIST = [
    'alpha',
    'beta',
    'gamma',
    'delta',
    'epsilon',
    'varepsilon',
    'theta',
    'lambda',
    'mu',
    'pi',
    'rho',
    'sigma',
    'tau',
    'phi',
    'varphi',
    'psi',
    'omega',
    'Delta',
    'Gamma',
    'Omega',
    'Sigma',
    'frac{}{}',
    'dfrac{}{}',
    'sqrt{}',
    'binom{}{}',
    'sum_{}^{}',
    'prod_{}^{}',
    'int_{}^{}',
    'lim_{}',
    'infty',
    'le',
    'ge',
    'ne',
    'in',
    'notin',
    'subset',
    'subseteq',
    'cup',
    'cap',
    'setminus',
    'emptyset',
    'forall',
    'exists',
    'implies',
    'iff',
    'Rightarrow',
    'to',
    'mapsto',
    'cdot',
    'cdots',
    'ldots',
    'times',
    'pm',
    'equiv',
    'pmod{}',
    'mid',
    'nmid',
    'mathbb{}',
    'mathcal{}',
    'overline{}',
    'vec{}',
    'langle',
    'rangle',
    'lfloor',
    'rfloor',
    'lceil',
    'rceil',
    'left(',
    'right)',
    'quad',
    'text{}',
    'textbf{}',
    'emph{}',
    'textit{}',
    'underline{}',
    'section{}',
    'section*{}',
    'subsection{}',
    'subsection*{}',
    'label{}',
    'ref{}',
    'eqref{}',
    'footnote{}',
    'item',
    'qedhere',
    'newcommand{}{}',
    'includegraphics{}',
    'caption{}',
    ...[
      'proof',
      'theorem',
      'lemma',
      'claim',
      'corollary',
      'proposition',
      'definition',
      'example',
      'remark',
      'align*',
      'align',
      'equation',
      'cases',
      'gather*',
      'itemize',
      'enumerate',
      'center',
      'tabular',
      'figure',
    ].map((n) => `begin{${n}}`),
  ];
  const word = () => {
    const a = t.selectionStart;
    return a === t.selectionEnd ? /\\([A-Za-z]+(?:\{[A-Za-z]*\*?)?)$/.exec(t.value.slice(Math.max(0, a - 40), a)) : null;
  };
  const closeList = () => $('comp').hidePopover();
  function complete() {
    const m = word(),
      c = $('comp'),
      w = m?.[1] || '';
    const l =
      w.length > 1 || w === 'b'
        ? LIST.filter((x) => x.startsWith(w) && x !== w && x !== w + '}')
            .sort((x, y) => (w === 'b' || w.startsWith('be') ? 0 : x.length - y.length))
            .slice(0, 7)
        : [];
    if (!l.length || /^[A-Za-z]/.test(t.value[t.selectionStart] || '')) return closeList();
    c.innerHTML = l
      .map(
        (x, i) =>
          `<button role="option" tabindex="-1" aria-selected="${!i}" data-w="${esc(x)}"><code>\\${esc(x)}</code><span>${sign(x)}</span></button>`,
      )
      .join('');
    c.showPopover();
    /* the colored copy of the text lies exactly under the field, so it tells where the cursor is */
    const row = $('thl').children[lineAt() - 1],
      col = t.selectionStart - (t.value.lastIndexOf('\n', t.selectionStart - 1) + 1) - m[0].length,
      r = document.createRange(),
      walk = document.createTreeWalker(row, 4);
    let n,
      k = 0;
    while ((n = walk.nextNode())) {
      if (n.parentElement.tagName === 'B') continue;
      if (k + n.length > col) {
        r.setStart(n, col - k);
        r.setEnd(n, col - k + 1);
        break;
      }
      k += n.length;
    }
    if (n) under(c, { getBoundingClientRect: () => r.getBoundingClientRect() });
  }
  const sign = (x) => {
    if (/^(begin|section|sub|label|ref|eqref|foot|item|qed|new|incl|cap|left|right|text|emph|under|quad)/.test(x)) return '';
    try {
      return katex.renderToString('\\' + x.replace(/\{\}/g, '{\\square}').replace(/^(mathbb|mathcal)\{.*/, '$1{R}'), {
        throwOnError: true,
      });
    } catch {
      return '';
    }
  };
  function take(b) {
    const a = t.selectionStart,
      m = word(),
      w = b.dataset.w;
    closeList();
    if (!m) return;
    const from = a - m[0].length,
      close = t.value[a] === '}' && w.includes('{') ? 1 : 0,
      env = /^begin\{(.*)\}$/.exec(w)?.[1];
    if (env === 'tabular') return (type('', from, a + close, 0), table());
    if (env === 'figure') return (type('', from, a + close, 0), figureMenu());
    if (env) {
      const pad = /^\s*/.exec(t.value.slice(t.value.lastIndexOf('\n', from - 1) + 1, from))[0],
        head = `\\begin{${env}}\n${pad}${ENV[env.replace('*', '')] ?? ''}`;
      return type(`${head}\n${pad}\\end{${env}}`, from, a + close, head.length);
    }
    const k = w.indexOf('{}');
    type('\\' + w, from, a + close, k < 0 ? w.length + 1 : k + 2);
  }
  $('comp').onmousedown = (e) => {
    e.preventDefault();
    const b = e.target.closest('button');
    if (b) take(b);
  };
  t.addEventListener('blur', () => setTimeout(closeList, 100));

  /* ---- toolbar and figures ---- */
  $('pt').addEventListener('mousedown', (e) => e.target.closest('button') && e.preventDefault());
  $('pt').onclick = (e) => {
    const x = e.target.closest('button')?.dataset.x;
    if (x === 'b') wrap('\\textbf{');
    if (x === 'i') wrap('\\emph{');
    if (x === 'm') {
      const a = t.selectionStart,
        b = t.selectionEnd;
      type(`$${t.value.slice(a, b)}$`, a, b, 1, 1 + b - a);
    }
    if (x === 'ul') envs('itemize', '  \\item ');
    if (x === 'ol') envs('enumerate', '  \\item ');
  };
  async function figure(url, cap = '') {
    const L = lab,
      now = on,
      id = await Figs.add(url);
    if (L !== lab || now !== on) return;
    const f = TexDoc.figure(id, cap);
    block(f, f.indexOf('\\caption{') + 9, cap.length);
  }
  const figureFrom = async (f) => {
    if (!f) return;
    try {
      await figure(await Figs.read(f));
    } catch {
      toast(tr('That picture could not be read. Use a PNG, JPEG, GIF, WebP or SVG file.'));
    }
  };
  $('pfile').onchange = () => {
    const f = $('pfile').files[0];
    $('pfile').value = '';
    figureFrom(f);
  };
  const pictures = () =>
    lab.items.flatMap((i) =>
      (i.models || [])
        .filter((m) => m.exprs?.length || m.layers?.length)
        .map((m) => [
          tr('Figure from “{name}”', { name: m.name === 'Blank' ? i.prob || tr('My graph') : m.name }),
          () => figure(Model.picture(m), m.name === 'Blank' ? '' : m.name),
        ]),
    );
  const figureMenu = () => menu($('ib'), [[tr('Figure from a file'), () => $('pfile').click()], ...pictures()]);
  $('ib').onclick = () =>
    menu($('ib'), [
      [tr('Equation on its own line'), () => block('\\[\n  \n\\]', 5)],
      [tr('Aligned equations'), () => envs('align*', '  ')],
      [tr('Heading'), () => block('\\section*{}', 10)],
      [tr('Table'), table],
      [tr('Figure from a file'), () => $('pfile').click()],
      ...pictures(),
      ...[tr('Theorem'), tr('Lemma'), tr('Claim'), tr('Definition'), tr('Proof')].map((n) => [tr(n), () => envs(n.toLowerCase())]),
    ]);
  t.addEventListener('paste', (e) => {
    const f = [...e.clipboardData.files].find((x) => /^image\//.test(x.type));
    if (f) (e.preventDefault(), figureFrom(f));
  });
  for (const k of ['dragover', 'drop'])
    $('te').addEventListener(k, (e) => {
      if (![...e.dataTransfer.items].some((i) => i.kind === 'file')) return;
      e.preventDefault();
      if (k === 'drop') figureFrom(e.dataTransfer.files[0]);
    });

  /* ---- the proof assistant, inside the editor ---- */
  const said = { ok: tr('Holds'), gap: tr('Gap'), wrong: tr('Wrong') };
  function openPanel(yes) {
    Keep.set('panel', yes);
    $('pa').classList.toggle('shut', !yes);
    $('pax').ariaExpanded = String(yes);
    $('pax').title = $('pax').ariaLabel = yes ? tr('Hide the proof assistant') : tr('Show the proof assistant');
  }
  function panel(lit = -1) {
    if (!on) return;
    const c = on.check,
      h = on.hint,
      l = ideas();
    for (const [id, k, w] of [
      ['pah', 'hint', tr('Thinking…')],
      ['pac', 'check', tr('Checking…')],
    ])
      (($(id).disabled = !!busy), ($(id).textContent = busy === k ? w : $(id).dataset.t));
    $('pab').innerHTML =
      `${h ? `<div class="hint"><button class="ib" data-d="unhint" aria-label="${tr('Remove the hint')}" title="${tr('Remove')}">${CROSS}</button>${h.err ? `<p class="err">${esc(h.err)}</p>` : `${tr('<b>Hint</b>{text}', { text: rich(h.text) })}`}</div>` : ''}
      ${c ? `<h3>${tr('Check')}<button class="lk" data-d="uncheck">${tr('Clear')}</button></h3>${c.of !== on.proof ? `<p>${tr('You have changed the proof since this check.')}</p>` : ''}<ul class="chk">${c.steps.map((s, k) => `<li class="${s.verdict} ${k === lit ? 'glow' : ''}"><button data-step="${k}"><b>${said[s.verdict]}</b>${rich(s.note, true)}</button></li>`).join('')}</ul>` : ''}
      ${l.length ? `<h3>${tr('May help here')}</h3><ul class="ideas">${l.map((x) => `<li><b>${rich(x.n, true)}</b><button class="lk" data-idea="${x.i}" aria-label="${tr('Insert {n}', { n: esc(x.n) })}">${tr('Insert')}</button><span>${rich(x.s, true)}</span></li>`).join('')}</ul>` : h || c ? '' : `<p>${tr('Ask for a hint, or have your proof checked. Theorems that fit appear here as you write.')}</p>`}`;
    if (lit >= 0) $('pab').querySelector('.glow')?.scrollIntoView({ block: 'nearest' });
  }
  $('pax').onclick = () => openPanel($('pa').classList.contains('shut'));
  $('pah').onclick = () =>
    work('hint', async (i) => {
      try {
        i.hint = { text: await Chat.hintFor() };
      } catch (e) {
        i.hint = { err: Answer.why(e) };
      }
    });
  $('pac').onclick = () => work('check', (i) => Chat.check(i));
  async function work(what, f) {
    if (busy || !on) return;
    Fermat.share.count(what === 'check' ? 'check_proof' : 'hint');
    const i = on;
    /* the answer is shown under the editor */
    if ($('texbox').hidden) preview(false);
    openPanel(true);
    busy = what;
    panel();
    await f(i);
    busy = '';
    if (on === i) (panel(), paint());
    $('pab').scrollTop = 0;
    touch();
  }
  $('pab').onclick = (e) => {
    const b = e.target.closest('button'),
      d = b?.dataset;
    if (!d) return;
    if (d.idea) {
      const [n, s] = IDEAS[d.idea].slice(0, 2).map((x) => tr(x));
      block(TexDoc.fromMd(`**${n.replace(/\$/g, '')}.** ${s}`));
    }
    if (d.step) {
      const p = place(on.check.steps[d.step].quote);
      p ? go(lineAt(p[0]), p) : toast(tr('That passage has changed since the check.'));
    }
    if (d.d === 'uncheck') ((on.check = null), panel(), paint(), touch());
    if (d.d === 'unhint') (delete on.hint, panel(), touch());
  };
  {
    const g = $('g4'),
      box = $('texbox'),
      set = (h) => {
        h = Math.min(Math.max(h, 90), box.offsetHeight - 200);
        box.style.setProperty('--pa', h + 'px');
        measure(g, h, 90, box.offsetHeight - 200);
        Keep.set('pa', h);
      },
      was = Keep.get('pa');
    if (was) box.style.setProperty('--pa', was + 'px');
    new ResizeObserver(() => box.offsetHeight && measure(g, $('pa').offsetHeight, 90, box.offsetHeight - 200)).observe(box);
    g.onpointerdown = (e) => {
      g.setPointerCapture(e.pointerId);
      openPanel(true);
      const from = $('pa').offsetHeight + e.clientY;
      g.onpointermove = (m) => set(from - m.clientY);
      g.onpointerup = g.onpointercancel = () => (g.onpointermove = null);
    };
    g.ondblclick = () => (box.style.removeProperty('--pa'), Keep.set('pa', undefined));
    g.onkeydown = (e) => {
      const d = { ArrowUp: 24, ArrowDown: -24 }[e.key];
      if (d) (e.preventDefault(), openPanel(true), set($('pa').offsetHeight + d));
    };
  }
  openPanel(Keep.get('panel', true));

  /* ---- export ---- */
  /* a zip file, for LaTeX with figures, which travel beside the text */
  function zip(files) {
    const U = (s) => new TextEncoder().encode(s),
      out = [],
      dir = [];
    let at = 0;
    for (const [name, data] of files) {
      const d = typeof data === 'string' ? U(data) : data,
        n = U(name);
      let c = ~0;
      for (const b of d) {
        c ^= b;
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
      }
      c = ~c >>> 0;
      const head = (sig) => {
        const a = new Uint8Array(sig === 0x04034b50 ? 30 : 46),
          w = new DataView(a.buffer),
          o = sig === 0x04034b50 ? 4 : 6;
        w.setUint32(0, sig, true);
        if (o === 6) (w.setUint16(4, 20, true), w.setUint32(42, at, true));
        w.setUint16(o, 20, true);
        w.setUint16(o + 8, 0x21, true);
        w.setUint32(o + 10, c, true);
        w.setUint32(o + 14, d.length, true);
        w.setUint32(o + 18, d.length, true);
        w.setUint16(o + 22, n.length, true);
        return a;
      };
      const l = head(0x04034b50);
      dir.push(head(0x02014b50), n);
      out.push(l, n, d);
      at += l.length + n.length + d.length;
    }
    const size = dir.reduce((a, b) => a + b.length, 0),
      e = new Uint8Array(22),
      w = new DataView(e.buffer);
    w.setUint32(0, 0x06054b50, true);
    w.setUint16(8, files.length, true);
    w.setUint16(10, files.length, true);
    w.setUint32(12, size, true);
    w.setUint32(16, at, true);
    return new Blob([...out, ...dir, e]).bytes();
  }
  const figFiles = (src) =>
    Figs.ids(src)
      .filter((id) => Figs.src(id))
      .map((id) => [
        `fig-${id}.${/^data:image\/png/.test(Figs.src(id)) ? 'png' : 'jpg'}`,
        Uint8Array.from(atob(Figs.src(id).split(',')[1]), (c) => c.charCodeAt(0)),
      ]);
  /* the finished page by itself, which the print rules in style.css turn into a PDF with selectable text */
  async function pdf(name) {
    const sheet = document.createElement('div');
    sheet.className = 'export paper';
    sheet.innerHTML = page(on.proof).html;
    document.body.append(sheet);
    try {
      await Promise.all([...sheet.querySelectorAll('img')].map((i) => i.decode().catch(() => {})));
      return await Fermat.savePDF(name);
    } finally {
      sheet.remove();
    }
  }
  async function save(kind) {
    if (!on.proof.trim()) return toast(tr('Write something first.'));
    const name = (
      title()
        .replace(/[^\p{L}\p{N} _-]+/gu, '')
        .trim() || tr('Proof')
    ).slice(0, 60);
    try {
      if (kind === 'copy') {
        await navigator.clipboard.writeText(TexDoc.file(on.proof, title()));
        return toast(tr('Copied the LaTeX file.'));
      }
      const figs = figFiles(on.proof),
        tex = TexDoc.file(on.proof, title());
      const saved =
        kind === 'pdf'
          ? await pdf(name)
          : figs.length
            ? await Fermat.saveFile(`${name}.zip`, await zip([[name + '.tex', tex], ...figs]))
            : await Fermat.saveFile(`${name}.tex`, new TextEncoder().encode(tex));
      if (saved) toast(tr('Saved as {saved}.', { saved }));
    } catch (e) {
      console.error(e);
      toast(tr('The file could not be saved. It may be open in another program.'));
    }
  }
  $('exb').onclick = () =>
    menu($('exb'), [
      ['PDF', () => save('pdf')],
      [figFiles(on.proof).length ? tr('LaTeX file with its figures (.zip)') : tr('LaTeX file (.tex)'), () => save('tex')],
      [tr('Copy LaTeX'), () => save('copy')],
    ]);

  /* ---- ideas that fit what is being written ---- */
  /* the start of each long word in the name of an idea, for proofs that are not in English */
  const stems = (name) =>
    LANGUAGE === 'en'
      ? []
      : (tr(name).match(LANGUAGE === 'zh-CN' ? /^\p{Script=Han}{2,3}/gu : /\p{L}{7,}/gu) || []).map((w) => w.slice(0, 7));
  function ideas() {
    const here = stage().now,
      all = on?.proof || '',
      prob = App.problem(on) ? Doc.text(on.p) : '';
    return IDEAS.map(([n, s, re], i) => {
      const g = new RegExp([re.source, ...stems(n)].join('|'), 'gi'),
        k = (x, w) => Math.min(3, (x.match(g) || []).length) * w;
      return { n: tr(n), s: tr(s), i, score: k(here, 4) + k(all, 1.5) + k(prob, 1.2) };
    })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  }
  /* where the writer is: the paragraph at the cursor, and its line */
  function stage() {
    const v = t.value,
      a = t.selectionStart,
      from = Math.max(0, v.slice(0, a).search(/\n[^\S\n]*\n(?![\s\S]*\n[^\S\n]*\n)/)),
      end = v.slice(a).search(/\n[^\S\n]*\n/);
    return { now: on ? v.slice(from, end < 0 ? v.length : a + end).trim() : '', line: lineAt() };
  }
  const api = {
    onchange: null,
    stage,
    zip,
    page,
    title,
    panel,
    /* the title follows the problem of the tab */
    assigned() {
      if (on) (draw(), panel());
    },
    show(item) {
      on = item;
      fold();
      busy = '';
      seen = -1;
      t.value = item.proof || '';
      t.setSelectionRange(t.value.length, t.value.length);
      $('te').scrollTop = pv.scrollTop = 0;
      closeList();
      shut();
      draw();
      panel();
    },
    hide() {
      on = null;
      clearTimeout(timer);
    },
    focus() {
      t.focus({ preventScroll: true });
    },
    /* the page has the name of the lab on it */
    renamed() {
      if (on) draw();
    },
    /* from the assistant or a document. The student can take it back */
    set(text, note) {
      const i = on,
        old = i.proof;
      i.proof = text;
      api.show(i);
      touch();
      if (note)
        toast(note, () => {
          i.proof = old;
          if (on === i) api.show(i);
          touch();
        });
    },
    get busy() {
      return busy;
    },
  };
  return api;
})();
