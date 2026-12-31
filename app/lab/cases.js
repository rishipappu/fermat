/* Small cases: values worked out by hand beside values of formulas, with the patterns in them. */
const Cases = (() => {
  let on = null;
  const START = { 2: ['2^n'], 3: ['P_n=(k-1)^n+(-1)^n(k-1)'], 4: ['n^2'] };
  const blank = (s) => ({
    from: s?.id === 3 ? 3 : 0,
    to: s?.id === 3 ? 10 : 8,
    cols: (s && START[s.id] ? START[s.id] : []).map((latex) => ({ id: uid(), latex })),
    mine: {},
    vars: s?.id === 3 ? { k: 3 } : {},
  });
  const rows = (c) => Array.from({ length: c.to - c.from + 1 }, (_, i) => c.from + i);
  /* the right side of the formula, as a sequence in n */
  const read = (latex) => {
    const at = latex.lastIndexOf('='),
      r = Tex.read('a_n=' + latex.slice(at + 1), 2, Prefs.get('deg'));
    if (r.type !== 'points') throw Error(tr('Use a formula in n'));
    return r;
  };
  const vars = (c) =>
    [
      ...new Set(
        c.cols.flatMap((x) => {
          try {
            return read(x.latex).vars;
          } catch {
            return [];
          }
        }),
      ),
    ].filter((v) => v !== 'n');
  function values(c, col) {
    const r = read(col.latex),
      env = Object.fromEntries(vars(c).map((v) => [v, c.vars[v] ?? 2]));
    return rows(c).map((n) => {
      try {
        const x = Formula.value(r.expr, { ...env, n });
        return isFinite(x) ? +x.toPrecision(12) : null;
      } catch {
        return null;
      }
    });
  }
  const hand = (c) =>
    rows(c).map((n) => {
      const s = String(c.mine[n] ?? '').trim();
      if (!s) return null;
      try {
        const x = Formula.value(s, {});
        return isFinite(x) ? x : null;
      } catch {
        return null;
      }
    });
  const say = (x) =>
    x === null
      ? ''
      : Number.isInteger(x)
        ? x.toLocaleString('en-US').replace(/,/g, Math.abs(x) >= 1e4 ? ',' : '')
        : String(+x.toPrecision(6));

  /* patterns are only claimed for the values in the table */
  function patterns(v, from) {
    const a = v.findIndex((x) => x !== null),
      run = [];
    for (let i = a; i >= 0 && i < v.length && v[i] !== null; i++) run.push(v[i]);
    const n0 = from + a,
      n = run.length,
      out = [],
      eq = (x, y) => Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y)),
      all = (f, k = 0) => run.slice(k).every((x, i) => eq(x, f(i + k)));
    if (n < 4) return n ? [tr('Fill in at least four values in a row to look for a pattern.')] : [];
    const d = run.slice(1).map((x, i) => x - run[i]),
      dd = d.slice(1).map((x, i) => x - d[i]),
      fact = (m) => (m < 2 ? 1 : m * fact(m - 1));
    const named = [
      [tr('These are the square numbers $n^2$.'), (m) => m * m],
      [tr('These are the powers $2^n$.'), (m) => 2 ** m],
      ['These are the triangular numbers $\\frac{n(n+1)}{2}$.', (m) => (m * (m + 1)) / 2],
      [tr('These are the factorials $n!$.'), fact],
    ].find(([, f]) => all((i) => f(n0 + i)));
    if (named) out.push(named[0]);
    if (all(() => run[0])) return [tr('Every value is the same.')];
    if (d.every((x) => eq(x, d[0])))
      out.push(
        d[0] > 0
          ? tr('Each value is {n} more than the one before.', { n: say(d[0]) })
          : tr('Each value is {n} less than the one before.', { n: say(-d[0]) }),
      );
    else if (dd.every((x) => eq(x, dd[0]))) out.push(tr('The differences go up by {n} each time, so a quadratic fits.', { n: say(dd[0]) }));
    else if (run.every((x) => x) && all((i) => (i ? run[i - 1] * (run[1] / run[0]) : run[0])))
      out.push(tr('Each value is {n} times the one before.', { n: say(run[1] / run[0]) }));
    else if (n >= 5) {
      const [p, q, r, s] = run,
        det = q * q - p * r,
        A = (q * r - p * s) / det,
        B = (q * s - r * r) / det,
        w = (x, t) => (eq(x, 1) ? t : eq(x, -1) ? `-${t}` : `${say(x)}${t}`);
      if (
        det &&
        Number.isInteger(+A.toFixed(9)) &&
        Number.isInteger(+B.toFixed(9)) &&
        +B.toFixed(9) &&
        all((i) => A * run[i - 1] + B * run[i - 2], 2)
      ) {
        const x = +A.toFixed(9),
          y = +B.toFixed(9);
        out.push(
          tr('Each value from the third on follows {rule}.', {
            rule: `$a_n = ${x ? w(x, 'a_{n-1}') : ''}${y > 0 && x ? ' + ' : ''}${w(y, 'a_{n-2}')}$`,
          }),
        );
      }
    }
    if (n >= 5 && run.every(Number.isInteger)) {
      const e = run.map((x) => Math.abs(x) % 2);
      if (e.every((x) => x === e[0])) out.push(e[0] ? tr('Every value is odd.') : tr('Every value is even.'));
    }
    return out.length ? out.map((x) => x) : [tr('No simple pattern in these values.')];
  }

  function draw() {
    const c = on.cases,
      vals = c.cols.map((x) => {
        try {
          return values(c, x);
        } catch {
          return null;
        }
      });
    $('cs0').innerHTML =
      `<h2>${on.prob ? tr('Small cases for {problem}', { problem: esc(on.prob) }) : tr('Small cases')}</h2><p>${tr('Work out the first few by hand, then add a formula and see if they agree.')}</p><table><thead><tr><th scope="col" aria-label="n">${rich('$n$', true)}</th><th scope="col">${tr('By hand')}</th>${c.cols.map((x) => `<th scope="col"><span>${rich(`$${x.latex}$`, true)}<button class="cx" data-x="${x.id}" aria-label="${tr('Remove this formula')}" title="${tr('Remove')}">${CROSS}</button></span></th>`).join('')}</tr></thead><tbody>${rows(
        c,
      )
        .map(
          (n, i) =>
            `<tr><th scope="row">${n}</th><td><input data-n="${n}" inputmode="decimal" autocomplete="off" aria-label="${tr('By hand, n = {n}', { n })}" value="${esc(c.mine[n] ?? '')}"></td>${vals.map((v) => `<td>${v ? say(v[i]) || '–' : '?'}</td>`).join('')}</tr>`,
        )
        .join('')}</tbody></table>`;
  }
  function side(i) {
    const c = i.cases,
      h = hand(c),
      v = vars(c),
      out = [];
    if (h.some((x) => x !== null)) out.push([tr('By hand'), patterns(h, c.from)]);
    for (const x of c.cols)
      try {
        const w = values(c, x),
          both = h.map((y, k) => (y === null || w[k] === null ? null : Math.abs(y - w[k]) < 1e-9)),
          m = both.filter((b) => b !== null),
          bad = both.indexOf(false);
        out.push([
          `$${x.latex}$`,
          [
            ...(m.length
              ? [
                  bad < 0
                    ? tr('Agrees with all {m} of your values.', { m: m.length })
                    : tr('Differs from your value at {place}.', { place: `$n = ${c.from + bad}$` }),
                ]
              : []),
            ...patterns(w, c.from),
          ],
        ]);
      } catch {}
    return `<h2>${tr('Formulas')}</h2><form id="cf0"><math-field id="cq" aria-label="${tr('Formula in n')}" placeholder="\\text{${tr('A formula in n')}}"></math-field><button class="pri">${tr('Add')}</button><p id="ce" role="alert"></p></form>
      <div class="f"><label for="ca0">${tr('Values of {letter}', { letter: letter('n') })}</label><span><input type="number" id="ca0" data-n0="from" value="${c.from}" aria-label="${tr('n from')}"> ${tr('to')} <input type="number" data-n0="to" value="${c.to}" aria-label="${tr('n to')}"></span></div>
      ${v.map((k) => `<div class="f"><label for="cv-${k}">${letter(k)}</label><input type="number" step="any" id="cv-${k}" data-cv="${esc(k)}" value="${c.vars[k] ?? 2}"></div>`).join('')}
      <h3>${tr('Patterns in these values')}</h3>${out.length ? `<ul class="pat">${out.map(([n, l]) => `<li><b>${rich(n, true)}</b>${l.map((x) => rich(x, true)).join(' ')}</li>`).join('')}</ul><p>${tr('A pattern in a few values is a guess, not a proof.')}</p>` : `<p>${tr('They appear here as the table fills up.')}</p>`}
      <div class="btns"><button class="gh" data-do="plotcases" ${out.length ? '' : 'disabled'}>${tr('Plot this')}</button></div>`;
  }
  const side0 = () => {
    if (on) $('cst').innerHTML = side(on);
  };
  $('cs0').addEventListener('input', (e) => {
    const n = e.target.dataset.n;
    if (n === undefined) return;
    on.cases.mine[n] = e.target.value;
    touch();
    side0();
  });
  $('cs0').addEventListener('keydown', (e) => {
    if (!/^(Enter|ArrowDown|ArrowUp)$/.test(e.key) || e.target.dataset.n === undefined) return;
    e.preventDefault();
    const l = [...$('cs0').querySelectorAll('[data-n]')];
    l[l.indexOf(e.target) + (e.key === 'ArrowUp' ? -1 : 1)]?.focus();
  });
  $('cs0').onclick = (e) => {
    const b = e.target.closest('[data-x]'),
      c = on.cases;
    if (!b) return;
    const k = c.cols.findIndex((x) => x.id === b.dataset.x),
      i = on,
      [g] = c.cols.splice(k, 1),
      again = () => {
        touch();
        if (on === i) (draw(), side0());
      };
    again();
    toast(tr('Removed the formula'), () => {
      c.cols.splice(k, 0, g);
      again();
    });
  };
  $('cst').addEventListener('change', (e) => api.change(e.target));
  $('cst').addEventListener('submit', (e) => {
    e.preventDefault();
    api.submit();
  });
  $('cst').addEventListener('keydown', (e) => {
    if (e.target.id === 'cq' && e.key === 'Enter') (e.preventDefault(), api.submit());
  });
  $('cst').addEventListener('click', (e) => e.target.closest('[data-do=plotcases]') && App.plotCases(on));
  const api = {
    blank,
    show(i) {
      on = i;
      draw();
      side0();
    },
    assigned: () => draw(),
    hide() {
      on = null;
    },
    submit() {
      const s = ($('cq').value || '').trim();
      try {
        if (!s) throw Error(tr('Write a formula in n, such as n^2'));
        read(s);
      } catch (e) {
        return ($('ce').textContent = e.message.replace(/\.$/, '') + '.');
      }
      on.cases.cols.push({ id: uid(), latex: s });
      touch();
      draw();
      side0();
      $('cq').focus();
    },
    change(t) {
      const c = on.cases,
        x = +t.value;
      if (t.dataset.n0) {
        const n = { from: c.from, to: c.to, [t.dataset.n0]: Math.round(x) };
        if (!isFinite(x) || n.to < n.from) return (toast(tr('The second number must be larger.')), side0());
        if (n.to - n.from > 40) return (toast(tr('The table can hold up to 41 values.')), side0());
        Object.assign(c, n);
      } else if (t.dataset.cv && isFinite(x)) c.vars[t.dataset.cv] = x;
      else return;
      touch();
      draw();
      side0();
    },
    edit(l, from, to) {
      const c = on.cases;
      l.forEach(read);
      l.forEach((latex) => c.cols.push({ id: uid(), latex }));
      const n = { from: Number.isFinite(from) ? Math.round(from) : c.from, to: Number.isFinite(to) ? Math.round(to) : c.to };
      if (n.to >= n.from && n.to - n.from <= 40) Object.assign(c, n);
      touch();
      draw();
      side0();
    },
    /* the table as expressions for a 2D model */
    plot(i) {
      const c = i.cases,
        h = hand(c),
        pts = rows(c)
          .map((n, k) => h[k] !== null && `(${n},${+h[k].toFixed(6)})`)
          .filter(Boolean);
      return {
        range: { x: [c.from - 0.5, c.to + 0.5] },
        exprs: [
          ...c.cols.map((x) => ({ latex: 'a_n=' + x.latex.slice(x.latex.lastIndexOf('=') + 1), opt: { from: c.from, to: c.to } })),
          ...(pts.length ? [{ latex: pts.join(',') }] : []),
        ],
        vars: Object.fromEntries(
          vars(c).map((k) => [k, { v: c.vars[k] ?? 2, min: -5, max: Math.max(10, c.vars[k] ?? 2), step: 1, auto: true }]),
        ),
      };
    },
    text: (i) => {
      const c = i.cases,
        h = hand(c);
      return `Table of small cases. By hand: ${
        rows(c)
          .map((n, k) => (h[k] === null ? '' : `n=${n}: ${h[k]}`))
          .filter(Boolean)
          .join(', ') || 'nothing yet'
      }. ${c.cols
        .map((x) => {
          try {
            return `Formula ${x.latex}: ${values(c, x).join(', ')} from n=${c.from}`;
          } catch {
            return '';
          }
        })
        .join('. ')}`;
    },
  };
  return api;
})();
