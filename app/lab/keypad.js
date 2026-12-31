/* The keypad under a graph. It types into the row that was used last. */
const Keypad = (() => {
  const K = (t, ins, o = {}) => ({ t, ins, ...o }),
    box = $('kp');
  const L2 = [K('x', 'x'), K('y', 'y'), K('a^2', '#@^2'), K('a^b', '#@^{#?}')],
    L3 = [K('x', 'x'), K('y', 'y'), K('z', 'z'), K('a^b', '#@^{#?}')];
  const left = (three) => [
    ...(three ? L3 : L2),
    K('(', '('),
    K(')', ')'),
    K('<', '<'),
    K('>', '>'),
    K('|a|', '\\left|#0\\right|'),
    K(',', ','),
    K('\\le', '\\le'),
    K('\\ge', '\\ge'),
    K('\\theta', '\\theta'),
    K('\\sqrt{\\phantom{a}}', '\\sqrt{#0}'),
    K('\\pi', '\\pi'),
    K('e', 'e'),
  ];
  const mid = '7 8 9 \\div 4 5 6 \\times 1 2 3 - 0 . = +'
    .split(' ')
    .map((c) => K(c, c === '\\div' ? '\\frac{#@}{#?}' : c === '\\times' ? '\\cdot' : c, { d: /[\d.]/.test(c) }));
  const F = ['sin', 'cos', 'tan', 'arcsin', 'arccos', 'arctan', 'ln', 'log', 'exp'].map((n) => K(`\\${n}`, `\\${n}\\left(#0\\right)`));
  const MORE = (three) => [
    ...F,
    K('\\frac{a}{b}', '\\frac{#0}{#?}'),
    K('\\sqrt[3]{a}', '\\sqrt[3]{#0}'),
    K('\\binom{n}{k}', '\\binom{#0}{#?}'),
    K('\\sum', '\\sum_{k=#0}^{#?}'),
    K('n!', '#@!'),
    K('a_n', '#@_{#?}'),
    K('\\{\\ \\}', '\\{#0\\}'),
    K('\\langle\\ \\rangle', '\\langle#0\\rangle'),
    K('\\left[\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}\\right]', '\\begin{bmatrix}#0&#?\\\\#?&#?\\end{bmatrix}', {
      l: tr('Matrix'),
    }),
    K('A^{T}', '#@^{T}', { l: tr('Transpose') }),
    K('A^{-1}', '#@^{-1}', { l: tr('Inverse') }),
    K('\\det', '\\det\\left(#0\\right)', { l: tr('Determinant') }),
    ...(three ? [K('\\rho', '\\rho'), K('\\varphi', '\\varphi')] : [K('r', 'r'), K('f(x)', 'f\\left(x\\right)')]),
  ];
  let more = false,
    three = false,
    typed;
  const key = (k, i, g) =>
    `<button class="${k.d ? 'd' : ''}" data-g="${g}" data-i="${i}" ${k.l ? `title="${tr(k.l)}" ` : ''}aria-label="${esc((k.l && tr(k.l)) || k.t.replace(/[\\{}]/g, ' ').trim())}">${texHtml(k.t)}</button>`;
  let sets = {};
  function draw() {
    sets = { a: more ? MORE(three) : left(three), b: mid };
    box.innerHTML = `<div class="ka ${more ? 'more' : ''}">${sets.a.map((k, i) => key(k, i, 'a')).join('')}</div>${`<div class="kb">${sets.b.map((k, i) => key(k, i, 'b')).join('')}</div>`}
      <div class="kc"><button data-c="more" aria-pressed="${more}">${tr('functions')}</button><button data-c="left" aria-label="${tr('Left')}"><svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg></button><button data-c="right" aria-label="${tr('Right')}"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button><button data-c="back" class="w" aria-label="${tr('Delete')}"><svg viewBox="0 0 24 24"><path d="M9 6h11v12H9l-6-6zM12 9.500l5 5M17 9.500l-5 5"/></svg></button><button data-c="enter" class="w pri" aria-label="${tr('Enter')}"><svg viewBox="0 0 24 24"><path d="M19 6v7H6M10 9l-4 4 4 4"/></svg></button></div>`;
  }
  box.onmousedown = (e) => e.preventDefault();
  box.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.c === 'more') {
      more = !more;
      draw();
      return box.querySelector('[data-c=more]').focus({ focusVisible: false });
    }
    const f = typed();
    if (!f) return;
    const c = b.dataset.c;
    if (c === 'enter') return Model.next();
    if (c) f.executeCommand({ left: 'moveToPreviousChar', right: 'moveToNextChar', back: 'deleteBackward' }[c]);
    else f.executeCommand(['insert', sets[b.dataset.g][b.dataset.i].ins, { focus: true, format: 'latex' }]);
    f.dispatchEvent(new InputEvent('input', { bubbles: true }));
  };
  return {
    show(yes, dim, field) {
      typed = field;
      three = dim === 3;
      box.hidden = !yes;
      $('kb').ariaExpanded = String(yes);
      $('kb').title = $('kb').ariaLabel = yes ? tr('Hide the keypad') : tr('Show the keypad');
      if (yes) draw();
    },
  };
})();
